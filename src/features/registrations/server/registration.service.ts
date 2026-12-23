import "server-only";
import { env } from "../../../config/env";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../../core/http/errors";
import type { PageMeta } from "../../../core/http/response";
import type {
  EventRecord,
  EventRegistration,
  Refund,
  SessionRegistration,
} from "../../../db/schemas";
import { agendaService, type AgendaService } from "../../agenda/server";
import { calendarService, type CalendarService } from "../../calendar/server";
import {
  eventAccess,
  type EventAccess,
  type EventActor,
} from "../../events/server";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import {
  paymentHoldService,
  paymentRefundService,
  type PaymentHoldService,
  type PaymentRefundService,
} from "../../payments/server";
import type {
  AttendeeCounts,
  AttendeeDto,
  AttendeeListQuery,
  SessionAttendeeCounts,
  SessionAttendeeDto,
} from "../schemas/attendees.schemas";
import type {
  CheckInBody,
  CheckInCounts,
  EventCheckInBody,
  CheckInDto,
  CheckInListQuery,
  CheckInLogItemDto,
  SessionCheckInDto,
} from "../schemas/check-ins.schemas";
import type {
  MyRegistrationDto,
  MyRegistrationListQuery,
  MyTicketDto,
  RegistrationDto,
  SessionBookingDto,
} from "../schemas/registrations.schemas";
import {
  alreadyCheckedInDetails,
  heldTicketPrice,
  toAttendeeDto,
  toSessionAttendeeDto,
  toCheckInDto,
  toCheckInLogItemDto,
  toMyTicketDto,
  toRegistrationDto,
  toRegistrationPaymentDto,
  toSessionBookingDto,
  toSessionCheckInDto,
  type RegistrationPrice,
} from "./registration.dto";
import {
  registrationRepository,
  type DbTransaction,
  type RegistrationRepository,
  type SessionForBooking,
} from "./registration.repository";
import { dayCheckInWindow, eventDayOf } from "../utils/attendance-day";
import { generateTicketCode } from "./ticket-code";

/** Who is asking: the signed-in user from the access token. */
export type RegistrationActor = Pick<CurrentUser, "id">;

export type RegistrationServiceDeps = {
  registrationRepository: RegistrationRepository;
  /** Who may touch which event (the same rule the events feature uses). */
  eventAccess: Pick<EventAccess, "getEventIfOrgOwns">;
  /** The seat hold of a paid ticket (the payments feature): runs inside `register`'s transaction. */
  paymentHolds: Pick<
    PaymentHoldService,
    | "findLiveHold"
    | "holdSeat"
    | "releaseHold"
    | "findLiveSessionHold"
    | "holdSessionSeat"
    | "releaseSessionHold"
  >;
  /**
   * The money going back when a user cancels a paid ticket or seat (the payments feature): the
   * debt is written inside the cancel's transaction, and sent to Stripe after it commits.
   */
  paymentRefunds: Pick<PaymentRefundService, "queueUserCancel" | "sendRefunds">;
  /**
   * The person's agenda (the agenda feature): a cancelled seat or ticket takes its sessions out of
   * it, inside the cancel's transaction, so a session without a seat can never stay planned.
   */
  agenda: Pick<
    AgendaService,
    "dropSessionAfterSeatCancel" | "dropEventSessionsAfterTicketCancel"
  >;
  /**
   * The person's Google Calendar (the calendar feature): the sessions that left the agenda with a
   * cancelled seat or ticket have their Google events deleted, after the cancel commits. Best
   * effort, never throws.
   */
  calendar: Pick<CalendarService, "removeSessionEvents" | "removeEventEvents">;
  /**
   * The person's notifications (the notifications feature): a free ticket tells the person
   * "you're registered", written inside the register transaction so it is saved or rolled back
   * together with the registration. (A paid ticket is confirmed by the payment webhook.)
   */
  notifications: Pick<NotificationService, "notify" | "dispatch">;
  now?: () => Date;
  newTicketCode?: () => string;
  /** How many hours before the start check-in opens. Default 6. */
  checkInOpensHoursBefore?: number;
  /** How many hours before a session starts its check-in opens. Default 2. */
  sessionCheckInOpensHoursBefore?: number;
};

/** The one answer to registering twice: it names the rule, so the page can say it plainly. */
const alreadyRegistered = () =>
  new ConflictError(
    "ALREADY_REGISTERED",
    "You are already registered for this event",
  );

/** The one answer to booking a seat twice: it names the rule, so the page can say it plainly. */
const alreadyBooked = () =>
  new ConflictError("ALREADY_BOOKED", "You have already booked a seat here");

/** What a ticket would cost this user: free, complimentary for a speaker, or paid for. */
type TicketPrice = RegistrationPrice;

// The door opens this long before the event starts (people arrive early) and shuts when it ends.
// The real value is the CHECK_IN_OPENS_HOURS_BEFORE setting (6 in production); this is the
// default when a service is built without one.
const DEFAULT_CHECK_IN_OPENS_HOURS_BEFORE = 6;
// A session's door opens this long before the session starts (a big session needs time to let
// everyone in) and shuts when it ends. The real value is SESSION_CHECK_IN_OPENS_HOURS_BEFORE.
const DEFAULT_SESSION_CHECK_IN_OPENS_HOURS_BEFORE = 2;
const HOUR_MS = 60 * 60 * 1000;

/**
 * An attendee's event registration. For now only free tickets: a speaker of the event gets a
 * complimentary one, everyone else pays the event's ticket price, and a price above 0 is refused
 * until Stripe is added (the one place to change is `register`, where the price is decided).
 */
export function createRegistrationService(deps: RegistrationServiceDeps) {
  const repo = deps.registrationRepository;
  const paymentHolds = deps.paymentHolds;
  const paymentRefunds = deps.paymentRefunds;
  const agenda = deps.agenda;
  const calendar = deps.calendar;
  const notifications = deps.notifications;
  const now = deps.now ?? (() => new Date());
  const newTicketCode = deps.newTicketCode ?? generateTicketCode;
  const checkInOpensHoursBefore =
    deps.checkInOpensHoursBefore ?? DEFAULT_CHECK_IN_OPENS_HOURS_BEFORE;
  const sessionCheckInOpensHoursBefore =
    deps.sessionCheckInOpensHoursBefore ??
    DEFAULT_SESSION_CHECK_IN_OPENS_HOURS_BEFORE;

  /**
   * The ONE place that decides what a ticket costs. A free event is free for everyone; on a paid
   * event the people who speak there get in for nothing and everybody else pays the price.
   */
  async function priceFor(
    tx: DbTransaction,
    event: EventRecord,
    userId: string,
  ): Promise<TicketPrice> {
    const { currency } = event;
    if (event.ticketPrice === 0) return { amount: 0, currency, reason: "free" };
    if (await repo.isSpeakerOfEvent(tx, userId, event.id)) {
      return { amount: 0, currency, reason: "complimentary_speaker" };
    }
    return { amount: event.ticketPrice, currency, reason: "paid" };
  }

  /** The event must be published, not over, and inside its registration window. */
  function assertOpenForRegistration(event: EventRecord, at: Date): void {
    // A draft is not public yet, so it is "not found", not "closed".
    if (event.status === "draft") throw new NotFoundError("Event not found");
    if (event.status === "cancelled") {
      throw new ConflictError("EVENT_CANCELLED", "This event was cancelled");
    }
    if (event.endAt <= at) {
      throw new ConflictError("EVENT_ENDED", "This event is over");
    }
    if (event.registrationOpensAt && at < event.registrationOpensAt) {
      throw new ConflictError(
        "REGISTRATION_NOT_OPEN",
        "Registration has not opened yet",
      );
    }
    // No closing time set means registration closes when the event starts.
    const closesAt = event.registrationClosesAt ?? event.startAt;
    if (at >= closesAt) {
      throw new ConflictError("REGISTRATION_CLOSED", "Registration is closed");
    }
  }

  /**
   * A seat the person is already paying for stays theirs even if registration closed after the
   * hold started, but never for a draft, a cancelled event, or one that is over.
   */
  function assertHoldStillValid(event: EventRecord, at: Date): void {
    if (event.status === "draft") throw new NotFoundError("Event not found");
    if (event.status === "cancelled") {
      throw new ConflictError("EVENT_CANCELLED", "This event was cancelled");
    }
    if (event.endAt <= at) {
      throw new ConflictError("EVENT_ENDED", "This event is over");
    }
  }

  /** A check-in, of the event or of a session, needs a published event that was not cancelled. */
  function assertEventPublished(event: EventRecord): void {
    if (event.status === "draft") {
      throw new ConflictError(
        "EVENT_NOT_PUBLISHED",
        "This event is not published yet",
      );
    }
    if (event.status === "cancelled") {
      throw new ConflictError("EVENT_CANCELLED", "This event was cancelled");
    }
  }

  /**
   * The session must be scheduled, and now must be inside its check-in window: from
   * `sessionCheckInOpensHoursBefore` before it starts until it ends. Returns its start, which a
   * scheduled session always has.
   */
  function assertSessionCheckInOpen(
    session: SessionForBooking,
    at: Date,
  ): Date {
    // A draft is not on the schedule, so it is "not found", not "closed".
    if (session.status === "draft") {
      throw new NotFoundError("Session not found");
    }
    if (session.status === "cancelled") {
      throw new ConflictError(
        "SESSION_CANCELLED",
        "This session was cancelled",
      );
    }
    // A scheduled session always has a time (a table check), so null is only a type guard.
    if (!session.startAt || !session.endAt) {
      throw new ConflictError(
        "CHECK_IN_NOT_OPEN",
        "This session has no time yet",
      );
    }
    if (at >= session.endAt) {
      throw new ConflictError(
        "CHECK_IN_CLOSED",
        "Check-in is closed: this session is over",
      );
    }
    if (
      at.getTime() <
      session.startAt.getTime() - sessionCheckInOpensHoursBefore * HOUR_MS
    ) {
      throw new ConflictError(
        "CHECK_IN_NOT_OPEN",
        `Session check-in opens ${sessionCheckInOpensHoursBefore} ${
          sessionCheckInOpensHoursBefore === 1 ? "hour" : "hours"
        } before the session starts`,
      );
    }
    return session.startAt;
  }

  /**
   * The event must be published and not cancelled, `date` must be one of its days, and now must be
   * inside THAT day's check-in window: from `checkInOpensHoursBefore` before the day's start (6 in
   * production, a year in dev) until that day's hours end, the event's end for the last day (see
   * dayCheckInWindow). So a late arrival is accepted while the day is still running, and a past
   * day is always refused.
   */
  function assertCheckInOpenFor(
    event: EventRecord,
    date: string,
    at: Date,
  ): void {
    assertEventPublished(event);
    if (at >= event.endAt) {
      throw new ConflictError(
        "CHECK_IN_CLOSED",
        "Check-in is closed: this event is over",
      );
    }
    const window = dayCheckInWindow(date, event, checkInOpensHoursBefore);
    if (!window) {
      throw new ConflictError(
        "NOT_AN_EVENT_DAY",
        `${date} is not a day of this event`,
      );
    }
    if (at < window.opensAt) {
      throw new ConflictError(
        "CHECK_IN_NOT_OPEN",
        `Check-in for ${date} opens ${checkInOpensHoursBefore} ${
          checkInOpensHoursBefore === 1 ? "hour" : "hours"
        } before that day starts`,
      );
    }
    if (at >= window.closesAt) {
      throw new ConflictError(
        "CHECK_IN_CLOSED",
        `Check-in for ${date} is over`,
      );
    }
  }

  return {
    /**
     * The signed-in user's own standing in one event: their registration (or null if they never
     * registered; a cancelled one comes back as cancelled) and the sessions they hold a seat in.
     * It only ever reads rows of `actor.id`, so nobody sees someone else's ticket, and an event
     * that does not exist answers the same as one they never registered for. It reads whatever the
     * event's state, so a ticket stays visible after the event is cancelled or over.
     */
    async getMyRegistration(
      eventId: string,
      actor: RegistrationActor,
    ): Promise<MyRegistrationDto> {
      const found = await repo.findOwnRegistration(eventId, actor.id);
      if (!found) return { registration: null, bookedSessionIds: [] };

      // A cancelled registration took its session bookings with it, so there is nothing to look up.
      const registered = found.registration.status === "registered";
      const bookedSessionIds = registered
        ? await repo.findBookedSessionIds(eventId, actor.id)
        : [];
      // The paid seats the person is still paying for, so the session page can say "Payment
      // pending" and send them back to the checkout.
      const held = registered
        ? await repo.findHeldSessionSeats(eventId, actor.id, now())
        : [];
      return {
        registration: toRegistrationDto(
          found.registration,
          heldTicketPrice(found.event, found.payment),
          found.payment,
        ),
        bookedSessionIds,
        pendingSessionBookings: held.map((seat) => ({
          sessionId: seat.sessionId,
          payment: toRegistrationPaymentDto(seat.payment),
        })),
      };
    },

    /**
     * One page of every event the signed-in user registered for ("My tickets"), cancelled ones
     * included unless filtered out. It only ever reads rows of `actor.id`, whatever the query
     * says (the query has no user field), and it reads whatever the event's state, so a ticket
     * stays listed after the event is cancelled or over.
     */
    async listMyRegistrations(
      query: MyRegistrationListQuery,
      actor: RegistrationActor,
    ): Promise<{ items: MyTicketDto[]; meta: PageMeta }> {
      const { page, pageSize, status, when, search } = query;
      const { rows, total } = await repo.listOwnRegistrations({
        userId: actor.id,
        status,
        when,
        search,
        now: now(),
        // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      return {
        items: rows.map(toMyTicketDto),
        meta: { page, pageSize, total },
      };
    },

    /**
     * ONE ticket of the signed-in user, in the same shape as a row of "My tickets": the page of a
     * single ticket (the QR code, the event, what can be done). It reads only rows of `actor.id`,
     * so an event the person never registered for, an unknown event and someone else's ticket all
     * answer the same 404. It reads whatever the event's state, so a cancelled event or ticket
     * still has its page.
     */
    async getMyTicket(
      eventId: string,
      actor: RegistrationActor,
    ): Promise<MyTicketDto> {
      const { rows } = await repo.listOwnRegistrations({
        userId: actor.id,
        eventId,
        status: "all",
        when: "all",
        now: now(),
        limit: 1,
        offset: 0,
      });
      const row = rows[0];
      if (!row) throw new NotFoundError("Ticket not found");
      return toMyTicketDto(row);
    },

    /**
     * The people registered for one event, one page, for the organizer's Attendees tab. Two
     * checks, in this order: the role must grant REGISTRATION_VIEW_EVENT (organizer) or
     * REGISTRATION_VIEW_ALL (admin), then the event must be reachable: an organizer reaches only
     * their own events and someone else's is a 404 (never a 403), an admin any event, and an
     * unapproved organizer none. The email is personal data: it leaves only through this check.
     * The counts cover the whole event, not the search, so the tab badges stay put while typing.
     */
    async listAttendees(
      eventId: string,
      query: AttendeeListQuery,
      actor: EventActor,
    ): Promise<{
      items: AttendeeDto[];
      meta: PageMeta & {
        counts: AttendeeCounts;
        checkInOpensHoursBefore: number;
      };
    }> {
      if (
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_ALL) &&
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_EVENT)
      ) {
        throw new ForbiddenError();
      }
      await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: false,
      });

      const { page, pageSize, status, checkedIn, date, sort, search } = query;
      const [{ rows, total }, counts] = await Promise.all([
        repo.listAttendees({
          eventId,
          status,
          checkedIn,
          date,
          sort,
          // An empty search (after trim) counts as no search.
          search: search || undefined,
          // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        // The badges follow the asked day too, so "pending on day 2" and its count agree.
        repo.countAttendees(eventId, date),
      ]);
      return {
        items: rows.map(toAttendeeDto),
        // The setting, so the door screen can tell which days are open (same rule, same number).
        meta: { page, pageSize, total, counts, checkInOpensHoursBefore },
      };
    },

    /**
     * The seats of one session, one page, with who checked in (`checkedIn=no` is the pending
     * list: booked, not yet at the door of the session). The same two checks as the event
     * attendee list, in the same order: the role must grant REGISTRATION_VIEW_EVENT (organizer)
     * or REGISTRATION_VIEW_ALL (admin), then the event must be reachable (an organizer's own,
     * else a 404; an admin any event). Then the session must be in THIS event, or it is a 404.
     * Names and emails leave only through these checks. The counts cover the whole session, not
     * the search or the filters.
     */
    async listSessionAttendees(
      eventId: string,
      sessionId: string,
      query: AttendeeListQuery,
      actor: EventActor,
    ): Promise<{
      items: SessionAttendeeDto[];
      meta: PageMeta & {
        counts: SessionAttendeeCounts;
        checkInOpensHoursBefore: number;
      };
    }> {
      if (
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_ALL) &&
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_EVENT)
      ) {
        throw new ForbiddenError();
      }
      await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: false,
      });
      if (!(await repo.sessionExistsInEvent(eventId, sessionId))) {
        throw new NotFoundError("Session not found");
      }

      const { page, pageSize, status, checkedIn, sort, search } = query;
      const [{ rows, total }, counts] = await Promise.all([
        repo.listSessionAttendees({
          eventId,
          sessionId,
          status,
          checkedIn,
          sort,
          // An empty search (after trim) counts as no search.
          search: search || undefined,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        repo.countSessionAttendees(sessionId),
      ]);
      return {
        items: rows.map(toSessionAttendeeDto),
        meta: {
          page,
          pageSize,
          total,
          counts,
          checkInOpensHoursBefore: sessionCheckInOpensHoursBefore,
        },
      };
    },

    /**
     * The check-in log of one event, one page: one row per check-in, newest first unless asked
     * otherwise, searchable and filterable by event day. The same two checks as the attendee list,
     * in the same order: the role must grant REGISTRATION_VIEW_EVENT (organizer) or
     * REGISTRATION_VIEW_ALL (admin), then the event must be reachable (an organizer's own, else a
     * 404; an admin any event; an unapproved organizer none). Names and emails leave only through
     * this check. The counts cover the whole event, not the search or the day.
     */
    async listCheckIns(
      eventId: string,
      query: CheckInListQuery,
      actor: EventActor,
    ): Promise<{
      items: CheckInLogItemDto[];
      meta: PageMeta & { counts: CheckInCounts };
    }> {
      if (
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_ALL) &&
        !actor.permissions.has(PERMISSION.REGISTRATION_VIEW_EVENT)
      ) {
        throw new ForbiddenError();
      }
      await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: false,
      });

      const { page, pageSize, search, date, sort } = query;
      const [{ rows, total }, counts] = await Promise.all([
        repo.listCheckIns({
          eventId,
          sort,
          date,
          // An empty search (after trim) counts as no search.
          search: search || undefined,
          // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        repo.countAttendees(eventId),
      ]);
      return {
        items: rows.map(toCheckInLogItemDto),
        meta: {
          page,
          pageSize,
          total,
          // People, not check-ins: the same figure the attendee list's tab badge shows.
          counts: {
            checkedIn: counts.checkedIn,
            registered: counts.registered,
          },
        },
      };
    },

    /**
     * Checks a person in at the door by their ticket code (typed, or read from the ticket's QR:
     * the same code either way, only the stored `method` differs). Checks in this order: the role
     * may check in (REGISTRATION_CHECKIN_EVENT for an organizer, REGISTRATION_CHECKIN_ALL for an
     * admin), the event is reachable (an organizer's own, otherwise 404), then in
     * ONE transaction that first locks the event row, as register and cancel do, so a check-in
     * and a cancel of the same ticket take turns and cannot both win:
     * the event is published, not cancelled and inside the check-in window, the code belongs to a
     * ticket of THIS event (another event's code is a 404), the ticket is still registered, and
     * the person has not been checked in for this event day. The door sends the day
     * (`attendanceDate`); it must be a day of the event whose window is open now
     * (`assertCheckInOpenFor`), so a multi-day event checks a person in once per event day and
     * every check-in lands on a day of the event.
     */
    async checkInAttendee(
      eventId: string,
      body: EventCheckInBody,
      actor: EventActor,
    ): Promise<CheckInDto> {
      if (
        !actor.permissions.has(PERMISSION.REGISTRATION_CHECKIN_ALL) &&
        !actor.permissions.has(PERMISSION.REGISTRATION_CHECKIN_EVENT)
      ) {
        throw new ForbiddenError();
      }
      await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: false,
      });

      const at = now();
      // Set inside the transaction by the check-in that was written; queued after the commit.
      let notification: NotifyResult | undefined;
      const result = await repo.transaction(async (tx) => {
        const event = await repo.lockEvent(tx, eventId);
        if (!event) throw new NotFoundError("Event not found");
        assertCheckInOpenFor(event, body.attendanceDate, at);

        const found = await repo.findRegistrationByTicketCode(
          tx,
          eventId,
          body.ticketCode,
        );
        if (!found) throw new NotFoundError("Ticket not found");
        if (found.registration.status !== "registered") {
          throw new ConflictError(
            "REGISTRATION_CANCELLED",
            "This ticket was cancelled",
          );
        }

        const checkIn = await repo.insertEventCheckIn(tx, {
          registrationId: found.registration.id,
          // The day the door picked, checked above: one of the event's days, open right now.
          attendanceDate: body.attendanceDate,
          checkedInBy: actor.id,
          method: body.method,
          at,
        });
        const person = {
          firstName: found.firstName,
          lastName: found.lastName,
          ticketCode: found.registration.ticketCode,
        };
        if (!checkIn) {
          // Say who it is and since when, so the door can tell the person apart from a mistake.
          const first = await repo.findEventCheckIn(
            tx,
            found.registration.id,
            body.attendanceDate,
          );
          throw new ConflictError(
            "ALREADY_CHECKED_IN",
            `${found.firstName} ${found.lastName} is already checked in today`,
            first ? alreadyCheckedInDetails(person, first.checkedInAt) : {},
          );
        }
        // The scan worked: tell the attendee. Only a NEW check-in gets here (a second scan of the
        // same ticket the same day is the "already checked in" conflict above), so one scan, one
        // notification.
        notification = await notifications.notify(
          {
            userId: found.registration.userId,
            type: "checked_in",
            title: `You're checked in at ${event.title}.`,
            body: "Enjoy the event!",
            eventId,
            registrationId: found.registration.id,
          },
          tx,
        );
        return toCheckInDto(checkIn, person);
      });
      // The transaction committed: only now may the notification's jobs be queued. Never throws.
      if (notification) await notifications.dispatch([notification]);
      return result;
    },

    /**
     * Checks a booked person in at the door of ONE session by their ticket code (typed, or read
     * from the ticket's QR; only the stored `method` differs). The code is only how the door says
     * WHO is standing there: it finds the registration and so the person, nothing else is trusted
     * from it. Same who-may-check-in rules as the event check-in, then in
     * ONE transaction that first locks the event row (so a check-in, a booking cancel and an
     * event cancel take turns): the event is published and not cancelled, the session is in it,
     * scheduled and inside ITS window (`sessionCheckInOpensHoursBefore` before it starts until it
     * ends), the code belongs to a ticket of THIS event (another event's code is a 404), the
     * person holds a seat in THIS session (a walk-in is not counted; a cancelled ticket has no
     * seat, so it fails here too),
     * they have already checked in to the event today (so nobody is in a session without having
     * come through the door), and this seat has not been used. "Today" is the day of this check-in
     * in the event's time zone, the same day the event check-in was written for.
     */
    async checkInToSession(
      eventId: string,
      sessionId: string,
      body: CheckInBody,
      actor: EventActor,
    ): Promise<SessionCheckInDto> {
      if (
        !actor.permissions.has(PERMISSION.REGISTRATION_CHECKIN_ALL) &&
        !actor.permissions.has(PERMISSION.REGISTRATION_CHECKIN_EVENT)
      ) {
        throw new ForbiddenError();
      }
      await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: false,
      });

      const at = now();
      return repo.transaction(async (tx) => {
        const event = await repo.lockEvent(tx, eventId);
        if (!event) throw new NotFoundError("Event not found");
        assertEventPublished(event);

        // The session of THIS event: a session of another event is "not found".
        const session = await repo.findSessionForBooking(
          tx,
          eventId,
          sessionId,
        );
        if (!session) throw new NotFoundError("Session not found");
        const sessionStart = assertSessionCheckInOpen(session, at);

        // Who is at the door: the ticket of THIS event that holds the code.
        const found = await repo.findRegistrationByTicketCode(
          tx,
          eventId,
          body.ticketCode,
        );
        if (!found) throw new NotFoundError("Ticket not found");
        const name = `${found.firstName} ${found.lastName}`;

        const booking = await repo.findSessionBooking(
          tx,
          sessionId,
          found.registration.userId,
        );
        if (booking?.status !== "registered") {
          throw new ConflictError(
            "SESSION_NOT_BOOKED",
            `${name} has no seat booked in this session`,
          );
        }

        // The event check-in this one builds on: the one for the event day this SESSION belongs
        // to (the first day whose hours had not ended when the session starts; see eventDayOf).
        // The session check-in window above ensures the session is on now, so this is the day
        // that is running at the event door.
        const eventCheckIn = await repo.findEventCheckIn(
          tx,
          found.registration.id,
          eventDayOf(sessionStart, event),
        );
        if (!eventCheckIn) {
          throw new ConflictError(
            "EVENT_CHECK_IN_REQUIRED",
            `${name} has not checked in to the event today. Check them in at the event door first`,
          );
        }

        const checkIn = await repo.insertSessionCheckIn(tx, {
          sessionRegistrationId: booking.id,
          eventCheckInId: eventCheckIn.id,
          checkedInBy: actor.id,
          method: body.method,
          at,
        });
        const person = {
          firstName: found.firstName,
          lastName: found.lastName,
          ticketCode: found.registration.ticketCode,
        };
        if (!checkIn) {
          const first = await repo.findSessionCheckIn(tx, booking.id);
          throw new ConflictError(
            "ALREADY_CHECKED_IN",
            `${name} is already checked in to this session`,
            first ? alreadyCheckedInDetails(person, first.checkedInAt) : {},
          );
        }
        return toSessionCheckInDto(checkIn, sessionId, person);
      });
    },

    /**
     * Registers the user for the event. Someone who is already registered gets a 409
     * ALREADY_REGISTERED that says so (their ticket is one `getMyRegistration` away). One
     * transaction: the event row is locked first, so two people cannot both take the last seat,
     * and the seat count, the price and the insert all see the same event.
     *
     * A FREE ticket (free event, or a speaker's complimentary one) is `registered` at once. A
     * PAID ticket only HOLDS the seat: the registration is `pending_payment` with a pending
     * payment (price and platform fee copied, 15 minutes), and the buyer pays on the checkout page.
     * It becomes `registered` only when the verified payment webhook says the money arrived. No
     * ticket code is shown and no check-in works while it is pending. Asking again while the hold
     * is open hands back the same hold. No Stripe call happens here: the PaymentIntent is created
     * afterwards, outside this transaction.
     */
    async register(
      eventId: string,
      actor: RegistrationActor,
    ): Promise<RegistrationDto> {
      const at = now();
      // Set inside the transaction by a free ticket; handed to the queues after the commit.
      let confirmation: NotifyResult | undefined;

      const result = await repo.transaction(async (tx) => {
        const event = await repo.lockEvent(tx, eventId);
        if (!event) throw new NotFoundError("Event not found");

        // First, so a registered person is told "already registered" and not "closed" or "full".
        const existing = await repo.findRegistration(tx, eventId, actor.id);
        if (existing?.status === "registered") throw alreadyRegistered();

        // A seat the person is already paying for: hand the same hold back. The hold is honoured
        // even when registration closed after it started, but never for an event that was
        // cancelled or is over.
        if (existing?.status === "pending_payment") {
          const live = await paymentHolds.findLiveHold(tx, existing.id, at);
          if (live) {
            assertHoldStillValid(event, at);
            return toRegistrationDto(
              existing,
              heldTicketPrice(event, live),
              live,
            );
          }
        }

        assertOpenForRegistration(event, at);

        const price = await priceFor(tx, event, actor.id);

        // The person was paying, but no longer has to (they became a speaker of the event, or the
        // ticket became free): let go of the old hold so the normal free path can run.
        if (existing?.status === "pending_payment" && price.reason !== "paid") {
          await paymentHolds.releaseHold(tx, existing.id);
          await repo.cancelPendingRegistration(tx, existing.id, at);
        }

        // A speaker of the event (speaker, moderator or host of a session of it) takes no seat: they
        // can always get in, even when the event is full, and registering early never pushes a
        // paying guest out. On a paid event `priceFor` already knows; on a free one it is asked.
        const complimentary =
          price.reason === "complimentary_speaker" ||
          (price.reason === "free" &&
            (await repo.isSpeakerOfEvent(tx, actor.id, eventId)));

        // No capacity means no limit. Unexpired holds count as taken seats; the person's own
        // ended hold does not, so they can take a free seat back. Complimentary tickets are never
        // counted (see countSeatsTaken) and never refused for lack of room.
        if (event.capacity !== null && !complimentary) {
          const seatsTaken = await repo.countSeatsTaken(tx, eventId, at);
          if (seatsTaken >= event.capacity) {
            throw new ConflictError("EVENT_FULL", "This event is full");
          }
        }

        const paid = price.reason === "paid";
        let registration: EventRegistration;
        if (paid && existing?.status === "pending_payment") {
          // Their earlier hold ran out but is still on the row: hold the seat again on it.
          registration = existing;
        } else {
          const result = await repo.upsertRegistration(tx, {
            eventId,
            userId: actor.id,
            ticketCode: newTicketCode(),
            at,
            status: paid ? "pending_payment" : "registered",
            ticketKind: complimentary ? "complimentary" : "standard",
          });
          // The event row is locked, so this does not happen today; if another code path that
          // skips the lock ever registers the user in between, the answer is the same.
          if (result.kind === "already_registered") throw alreadyRegistered();
          // Two tickets drew the same random code (about one in a trillion). The UNIQUE
          // constraint refused it, so nothing was written; asking again draws a new code.
          if (result.kind === "ticket_code_taken") {
            throw new ConflictError(
              "TICKET_CODE_TAKEN",
              "Could not create your ticket, please try again",
            );
          }
          registration = result.registration;
        }

        if (!paid) {
          // A free ticket is confirmed right here (a paid one, by the payment webhook). Written
          // in this transaction: no registration without its notification, and the other way.
          confirmation = await notifications.notify(
            {
              userId: actor.id,
              type: "registration_confirmed",
              title: `You're registered for ${event.title}.`,
              body: "Your ticket is ready in My tickets.",
              eventId,
              registrationId: registration.id,
            },
            tx,
          );
          return toRegistrationDto(registration, price);
        }

        // A paid ticket: hold the seat. If anything is refused here (no fee set, the organizer
        // cannot be paid, too many open holds) the whole transaction rolls back, so no
        // pending registration is left behind.
        const hold = await paymentHolds.holdSeat(tx, {
          userId: actor.id,
          organizerId: event.organizerId,
          eventRegistrationId: registration.id,
          itemAmount: price.amount,
          currency: price.currency,
          at,
        });
        return toRegistrationDto(
          registration,
          heldTicketPrice(event, hold),
          hold,
        );
      });

      // The transaction committed: only now may the notification's jobs be queued (a worker would
      // not find the row before). Never throws, so a Redis outage cannot fail the registration.
      if (confirmation) await notifications.dispatch([confirmation]);
      return result;
    },

    /**
     * Books the user a seat in one session. Needs a registered event registration, so a person
     * who never registered, or cancelled, is sent back to register first. Booking stops when the
     * session starts, so nobody can book a session that is running or already over, however
     * long ago they registered for the event. Only sessions with `requiresRegistration` have
     * seats. Booking stops when registration for the event closes (`registrationClosesAt`, or the
     * event start), the same moment cancelling a seat stops, and also when the session starts.
     * The limit is the hall's capacity; an online session has no hall, so it has no limit
     * (like an event without a capacity). Under the event lock, so the last seat goes to one
     * person. A cancelled booking is revived by booking again.
     *
     * A FREE session (price 0, or a speaker of the event) is `registered` at once. A PAID one only
     * HOLDS the seat: `pending_payment` with a pending payment (the session price plus the same
     * platform fee as a ticket, 15 minutes); the buyer pays on the checkout page and the verified
     * webhook makes it `registered`. Asking again while the hold is open hands back the same hold.
     * No Stripe call happens here.
     */
    async bookSession(
      eventId: string,
      sessionId: string,
      actor: RegistrationActor,
    ): Promise<SessionBookingDto> {
      const at = now();

      return repo.transaction(async (tx) => {
        // The same lock as registering and cancelling: a booking waits for them and they for it.
        const event = await repo.lockEvent(tx, eventId);
        // A draft is not public yet, so it is "not found", not "closed".
        if (!event || event.status === "draft") {
          throw new NotFoundError("Event not found");
        }
        if (event.status === "cancelled") {
          throw new ConflictError(
            "EVENT_CANCELLED",
            "This event was cancelled",
          );
        }

        const session = await repo.findSessionForBooking(
          tx,
          eventId,
          sessionId,
        );
        // A draft session is not on the public schedule, so it is "not found" too.
        if (!session || session.status === "draft") {
          throw new NotFoundError("Session not found");
        }
        if (session.status === "cancelled") {
          throw new ConflictError(
            "SESSION_CANCELLED",
            "This session was cancelled",
          );
        }
        if (!session.requiresRegistration) {
          throw new ConflictError(
            "SESSION_NOT_BOOKABLE",
            "This session does not need a booking",
          );
        }
        // A scheduled session always has a time (a table check), so null is only a type guard.
        if (!session.startAt || session.startAt <= at) {
          throw new ConflictError(
            "SESSION_STARTED",
            "Booking is closed: this session has already started",
          );
        }
        // No hall is normal for an online session (no limit). For an in-person or hybrid session
        // it means the room is not chosen yet, so there is no capacity to count seats against.
        if (session.hallCapacity === null && session.mode !== "online") {
          throw new ConflictError(
            "SESSION_NOT_BOOKABLE",
            "This session has no hall yet, so it cannot be booked",
          );
        }

        // The event registration must be a live one: a cancelled ticket does not count.
        const registration = await repo.findRegistration(tx, eventId, actor.id);
        if (registration?.status !== "registered") {
          throw new ConflictError(
            "EVENT_REGISTRATION_REQUIRED",
            "Register for the event first, then book your seat",
          );
        }

        // Before the speaker, price and seat rules: a booked person hears "already booked".
        const existing = await repo.findSessionBooking(tx, sessionId, actor.id);
        if (existing?.status === "registered") throw alreadyBooked();

        // A seat the person is already paying for: hand the same hold back.
        if (existing?.status === "pending_payment") {
          const live = await paymentHolds.findLiveSessionHold(
            tx,
            existing.id,
            at,
          );
          if (live) return toSessionBookingDto(existing, live);
        }

        // Booking a seat follows the same window as cancelling one: it stops when registration for
        // the event closes (no closing time means the event start). A seat the person is already
        // paying for (the live hold above) is honoured even if the window closed meanwhile, like
        // an event ticket's hold.
        const closesAt = event.registrationClosesAt ?? event.startAt;
        if (at >= closesAt) {
          throw new ConflictError(
            "REGISTRATION_CLOSED",
            "Registration for the event has closed, so seats can no longer be booked",
          );
        }

        if (await repo.isSpeakerOfSession(tx, actor.id, sessionId)) {
          throw new ConflictError(
            "SPEAKER_CANNOT_BOOK",
            "You are speaking in this session, so you do not need a seat",
          );
        }

        // A free session is free for everyone. On a paid one the people who speak anywhere in this
        // event get their seat for nothing (as they get the event ticket); everybody else pays the
        // session price plus the platform fee.
        const free =
          session.price === 0 ||
          (await repo.isSpeakerOfEvent(tx, actor.id, eventId));

        // The person was paying, but no longer has to (they became a speaker of the event, or the
        // session became free): let go of the old hold so the normal free path can run.
        if (existing?.status === "pending_payment" && free) {
          await repo.cancelPendingSessionBooking(tx, existing.id, at);
          await paymentHolds.releaseSessionHold(tx, existing.id);
        }

        // Unexpired holds count as taken seats; the person's own ended hold does not, so they can
        // take the seat back.
        if (session.hallCapacity !== null) {
          const seatsTaken = await repo.countSessionSeatsTaken(
            tx,
            sessionId,
            at,
          );
          if (seatsTaken >= session.hallCapacity) {
            throw new ConflictError("SESSION_FULL", "This session is full");
          }
        }

        if (free) {
          const booking = await repo.upsertSessionBooking(tx, {
            sessionId,
            userId: actor.id,
            at,
          });
          // Null: the row turned `registered` between the read above and this write. The event row
          // is locked, so this does not happen today; the answer is the same if it ever does.
          if (!booking) throw alreadyBooked();
          return toSessionBookingDto(booking);
        }

        // A paid seat only HOLDS the seat: `pending_payment` with a pending payment (price and
        // platform fee copied, 15 minutes). It becomes `registered` only when the verified payment
        // webhook says the money arrived. If anything is refused below (no fee set, the organizer
        // cannot be paid, too many open holds) the whole transaction rolls back, so no pending seat
        // is left behind.
        let booking: SessionRegistration | null;
        if (existing?.status === "pending_payment") {
          // Their earlier hold ran out but is still on the row: hold the seat again on it.
          booking = existing;
        } else {
          booking = await repo.upsertSessionBooking(tx, {
            sessionId,
            userId: actor.id,
            at,
            status: "pending_payment",
          });
        }
        if (!booking) throw alreadyBooked();

        const hold = await paymentHolds.holdSessionSeat(tx, {
          userId: actor.id,
          organizerId: event.organizerId,
          sessionRegistrationId: booking.id,
          itemAmount: session.price,
          currency: event.currency,
          at,
        });
        return toSessionBookingDto(booking, hold);
      });
    },

    /**
     * Cancels the user's own seat in one session; the seat is free again at once. Allowed until
     * registration for the event closes (the same moment cancelling the event registration
     * stops): a seat freed on the event day is too late for anyone else to take. A closing time
     * is never later than the event start, and a session never starts before its event, so this
     * also covers "the session has not started". A seat already used to check in cannot be
     * cancelled. Cancelling twice answers the cancelled booking again. A session of another
     * event, or a seat never booked, is a 404.
     */
    async cancelSessionBooking(
      eventId: string,
      sessionId: string,
      actor: RegistrationActor,
    ): Promise<SessionBookingDto> {
      const at = now();
      // The refund this cancel owes (a paid seat): inserted inside the transaction, sent after it.
      let owed: Refund[] = [];
      // True once THIS call cancelled the seat (not when it was already cancelled).
      let seatCancelled = false;

      const result = await repo.transaction(async (tx) => {
        // The same lock as registering and booking: a cancel waits for them and they for it.
        const event = await repo.lockEvent(tx, eventId);
        if (!event) throw new NotFoundError("Booking not found");

        // The session of THIS event; a cancelled session is allowed, so a leftover seat can go.
        const session = await repo.findSessionForBooking(
          tx,
          eventId,
          sessionId,
        );
        if (!session) throw new NotFoundError("Booking not found");

        const booking = await repo.findSessionBooking(tx, sessionId, actor.id);
        if (!booking) throw new NotFoundError("Booking not found");
        if (booking.status === "cancelled") {
          // Answered again as it stands, with the refund if the seat was paid for.
          return toSessionBookingDto(
            booking,
            await repo.findLatestSessionPayment(tx, booking.id),
          );
        }
        // A seat still being paid for is let go from the payment side (the PaymentIntent on
        // Stripe has to be cancelled too, which only the payment code does).
        if (booking.status === "pending_payment") {
          throw new ConflictError(
            "PAYMENT_PENDING",
            "Your seat is held while you pay. Cancel the payment from the checkout page",
          );
        }

        // No closing time set means registration closes when the event starts.
        const closesAt = event.registrationClosesAt ?? event.startAt;
        if (at >= closesAt) {
          throw new ConflictError(
            "CANCELLATION_CLOSED",
            "Registration has closed, so this booking can no longer be cancelled",
          );
        }
        if (await repo.hasSessionCheckIn(tx, booking.id)) {
          throw new ConflictError(
            "ALREADY_CHECKED_IN",
            "You have already checked in to this session, so the booking can't be cancelled",
          );
        }

        const cancelled = await repo.cancelSessionBooking(tx, booking.id, at);
        // The event row is locked, so the row is still `registered`; this only guards that.
        if (!cancelled) {
          throw new ConflictError(
            "BOOKING_CHANGED",
            "Your booking changed while you were cancelling. Reload and try again",
          );
        }
        // No seat, no place in the plan: the session leaves the agenda with the seat, so it cannot
        // stay the first choice of its clash group (or of the Google Calendar) without one.
        await agenda.dropSessionAfterSeatCancel(sessionId, actor, tx);
        seatCancelled = true;
        // A seat that was PAID for owes the buyer the seat's price back (the platform fee stays).
        // The debt is written in this same transaction, so the cancel can never lose its refund;
        // Stripe is called after the commit.
        const payment = await repo.findLatestSessionPayment(tx, booking.id);
        owed = await paymentRefunds.queueUserCancel(
          tx,
          payment ? [payment] : [],
        );
        return toSessionBookingDto(
          cancelled,
          owed.length > 0
            ? await repo.findLatestSessionPayment(tx, booking.id)
            : payment,
        );
      });

      if (owed.length > 0) {
        await paymentRefunds.sendRefunds(owed.map((refund) => refund.id));
      }
      // The session left the agenda with the seat, so its Google Calendar event goes too (after
      // the commit: Google is never called while the database holds a lock). Never throws.
      if (seatCancelled) await calendar.removeSessionEvents(actor, [sessionId]);
      return result;
    },

    /**
     * Cancels the user's own registration, and the seats they booked in this event's sessions,
     * in one transaction (the seat is free again at once). Allowed until registration closes,
     * the same moment registering stops. Cancelling twice answers the cancelled registration
     * again. The ticket code stays on the cancelled row but no longer works; registering again
     * flips the row back with a new code. A PAID ticket, and every paid session seat cancelled with
     * it, owes the buyer the PRICE back (the platform fee stays): see `queueUserCancel`.
     * Answers what `getMyRegistration` would answer now.
     */
    async cancelMyRegistration(
      eventId: string,
      actor: RegistrationActor,
    ): Promise<MyRegistrationDto> {
      const at = now();
      // The refunds this cancel owes (the ticket and its paid seats): inserted inside the
      // transaction, sent after it commits.
      let owed: Refund[] = [];
      // True once THIS call cancelled the ticket (not when it was already cancelled).
      let ticketCancelled = false;
      // Set inside the transaction by the call that cancelled it; queued after the commit.
      let cancellation: NotifyResult | undefined;

      const result = await repo.transaction(async (tx) => {
        // The same lock as registering: a cancel and a register for this event take turns.
        const event = await repo.lockEvent(tx, eventId);
        if (!event) throw new NotFoundError("Registration not found");
        const existing = await repo.findRegistration(tx, eventId, actor.id);
        if (!existing) throw new NotFoundError("Registration not found");

        const payment = await repo.findLatestPayment(tx, existing.id);
        const price = heldTicketPrice(event, payment);
        if (existing.status === "cancelled") {
          return {
            registration: toRegistrationDto(existing, price, payment),
            bookedSessionIds: [],
          };
        }
        // A seat still being paid for is let go from the payment side (the PaymentIntent on
        // Stripe has to be cancelled too, which only the payment code does).
        if (existing.status === "pending_payment") {
          throw new ConflictError(
            "PAYMENT_PENDING",
            "Your seat is held while you pay. Cancel the payment from the checkout page",
          );
        }

        // No closing time set means registration closes when the event starts.
        const closesAt = event.registrationClosesAt ?? event.startAt;
        if (at >= closesAt) {
          throw new ConflictError(
            "CANCELLATION_CLOSED",
            "Registration has closed, so it can no longer be cancelled",
          );
        }
        // can not cancel event if you are chck in
        if (await repo.hasCheckIn(tx, existing.id)) {
          throw new ConflictError(
            "ALREADY_CHECKED_IN",
            "You have already checked in, so this registration can't be cancelled",
          );
        }

        // What this cancel ends and the buyer paid for: the ticket, and every session seat that is
        // cancelled with it. Read BEFORE the seats are cancelled.
        const paid = await repo.findPaymentsEndedByTicketCancel(tx, {
          eventId,
          userId: actor.id,
          eventRegistrationId: existing.id,
        });

        const cancelled = await repo.cancelRegistration(tx, existing.id, at);
        // The event row is locked, so the row is still `registered`; this only guards that.
        if (!cancelled) {
          throw new ConflictError(
            "REGISTRATION_CHANGED",
            "Your registration changed while you were cancelling. Reload and try again",
          );
        }
        await repo.cancelSessionBookings(tx, eventId, actor.id, at);
        // Every seat of the event went with the ticket, so its sessions leave the agenda too.
        await agenda.dropEventSessionsAfterTicketCancel(eventId, actor, tx);
        ticketCancelled = true;
        // A seat still being paid for must not outlive the ticket it needs.
        await repo.releaseSessionHolds(tx, eventId, actor.id, at);

        // The buyer is owed the PRICE of each paid ticket and seat back (the platform fee stays).
        // The debt is written in this same transaction, so the cancel can never lose its refund;
        // Stripe is called after the commit.
        owed = await paymentRefunds.queueUserCancel(tx, paid);
        // Told in this transaction, once: only the call that really cancelled gets here (cancelling
        // again answers early above). The refund, if any, has its own notification when it is paid.
        cancellation = await notifications.notify(
          {
            userId: actor.id,
            type: "registration_cancelled",
            title: `Your registration for ${event.title} was cancelled.`,
            body:
              owed.length > 0
                ? "Your refund is on its way."
                : "Nothing was charged, so there is nothing to refund.",
            eventId,
            registrationId: existing.id,
          },
          tx,
        );
        const latest =
          owed.length > 0
            ? await repo.findLatestPayment(tx, existing.id)
            : payment;

        return {
          registration: toRegistrationDto(cancelled, price, latest),
          bookedSessionIds: [],
        };
      });

      // The transaction committed: only now may the notification's jobs be queued. Never throws.
      if (cancellation) await notifications.dispatch([cancellation]);
      if (owed.length > 0) {
        await paymentRefunds.sendRefunds(owed.map((refund) => refund.id));
      }
      // Every session of the event left the agenda with the ticket, so their Google Calendar
      // events go too (after the commit; never throws).
      if (ticketCancelled) await calendar.removeEventEvents(actor, eventId);
      return result;
    },
  };
}

export type RegistrationService = ReturnType<typeof createRegistrationService>;

export const registrationService = createRegistrationService({
  registrationRepository,
  eventAccess,
  paymentHolds: paymentHoldService,
  paymentRefunds: paymentRefundService,
  agenda: agendaService,
  calendar: calendarService,
  notifications: notificationService,
  checkInOpensHoursBefore: env.CHECK_IN_OPENS_HOURS_BEFORE,
  sessionCheckInOpensHoursBefore: env.SESSION_CHECK_IN_OPENS_HOURS_BEFORE,
});
