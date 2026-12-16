import "server-only";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../../../db/dbClient";
import {
  eventCheckInsTable,
  eventRegistrationsTable,
  eventsTable,
  paymentsTable,
  pollsTable,
  pollVotesTable,
  sessionsTable,
  venuesTable,
} from "../../../db/schemas";

/** The most polls one query reads: the service shows the top few and adds up the rest. */
const ANALYTICS_POLL_QUERY_LIMIT = 50;

// Every method takes the organizer's PROFILE id (organizer_profiles.id, what events.organizer_id
// holds) and uses it in its WHERE. The service finds that id from the login; nothing here reads it
// from a request, so a query can never be pointed at another organizer's events.

/** One event of "My events" as the database gives it. */
export type OrganizerTopEventRow = {
  id: string;
  slug: string;
  title: string;
  status: "draft" | "published" | "cancelled";
  startAt: Date;
  endAt: Date;
  timezone: string;
  city: string | null;
  ticketPrice: number;
  currency: string;
  capacity: number | null;
  registered: number;
  sessionCount: number;
};

// `count(*) filter (where ...)` counts several things in ONE scan. ::int because count() is a
// bigint in Postgres, which node-postgres would hand back as a string.
const countWhere = (condition: SQL | undefined) =>
  sql<number>`(count(*) filter (where ${condition ?? sql`true`}))::int`;

/** The day (IST) a timestamp falls in, as "yyyy-mm-dd". Used in SELECT and GROUP BY alike. */
const dayOf = (column: PgColumn) =>
  sql<string>`to_char(date_trunc('day', ${column} at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')`;

const ownEvents = (organizerId: string) =>
  eq(eventsTable.organizerId, organizerId);

export const organizerDashboardRepository = {
  //* The KPI cards: three small queries the service sends together (Promise.all).

  /**
   * The organizer's events by what the organizer sees, in one scan. "Completed" is a published
   * event that is over (`end_at < now`), "published" one that is not; a cancelled event is
   * neither.
   */
  async countEventsByStatus(
    organizerId: string,
    now: Date,
  ): Promise<{ published: number; draft: number; completed: number }> {
    const [row] = await db
      .select({
        published: countWhere(
          and(eq(eventsTable.status, "published"), gte(eventsTable.endAt, now)),
        ),
        draft: countWhere(eq(eventsTable.status, "draft")),
        completed: countWhere(
          and(eq(eventsTable.status, "published"), lt(eventsTable.endAt, now)),
        ),
      })
      .from(eventsTable)
      .where(ownEvents(organizerId));
    return row ?? { published: 0, draft: 0, completed: 0 };
  },

  /** Registrations that are still on across the organizer's events, and those since `weekStart`. */
  async countRegistrations(
    organizerId: string,
    weekStart: Date,
  ): Promise<{ total: number; thisWeek: number }> {
    const [row] = await db
      .select({
        total: sql<number>`count(*)::int`,
        thisWeek: countWhere(
          gte(eventRegistrationsTable.registeredAt, weekStart),
        ),
      })
      .from(eventRegistrationsTable)
      .innerJoin(
        eventsTable,
        eq(eventsTable.id, eventRegistrationsTable.eventId),
      )
      .where(
        and(
          ownEvents(organizerId),
          eq(eventRegistrationsTable.status, "registered"),
        ),
      );
    return row ?? { total: 0, thisWeek: 0 };
  },

  /**
   * The seats of the organizer's published events that are not over, counting only events with a
   * seat limit: how many are taken (standard tickets only: a speaker's complimentary ticket takes
   * no seat) and how many there are. The service turns it into a percentage.
   */
  async sumSeats(
    organizerId: string,
    now: Date,
  ): Promise<{ taken: number; capacity: number }> {
    const taken = sql<number>`(
      select count(*)::int
      from ${eventRegistrationsTable}
      where ${eventRegistrationsTable.eventId} = ${eventsTable.id}
        and ${eventRegistrationsTable.status} = 'registered'
        and ${eventRegistrationsTable.ticketKind} = 'standard'
    )`;
    const [row] = await db
      .select({
        taken: sql<number>`coalesce(sum(${taken}), 0)::int`,
        capacity: sql<number>`coalesce(sum(${eventsTable.capacity}), 0)::int`,
      })
      .from(eventsTable)
      .where(
        and(
          ownEvents(organizerId),
          eq(eventsTable.status, "published"),
          gte(eventsTable.endAt, now),
          isNotNull(eventsTable.capacity),
        ),
      );
    return row ?? { taken: 0, capacity: 0 };
  },

  //* The registrations chart.

  /**
   * Registrations that are still on, counted per day (IST) from `since` on. A day with none has
   * no row (the service fills it with a zero). It reads one period more than the chart shows, so
   * the service can compare the last days with the days before them.
   */
  async countRegistrationsByDay(
    organizerId: string,
    since: Date,
  ): Promise<{ date: string; total: number }[]> {
    const day = dayOf(eventRegistrationsTable.registeredAt);
    return db
      .select({ date: day, total: sql<number>`count(*)::int` })
      .from(eventRegistrationsTable)
      .innerJoin(
        eventsTable,
        eq(eventsTable.id, eventRegistrationsTable.eventId),
      )
      .where(
        and(
          ownEvents(organizerId),
          eq(eventRegistrationsTable.status, "registered"),
          gte(eventRegistrationsTable.registeredAt, since),
        ),
      )
      .groupBy(day);
  },

  //* "My events".

  /**
   * The organizer's `limit` events with the most registrations (registrations still on), most
   * first. An event with none counts as 0, so it comes last; the later start and then the id break
   * ties, so the list never changes order between two calls.
   *
   * The registrations are counted once, grouped, for the organizer's events only (the join and
   * the WHERE keep the grouping away from other organizers' registrations). `sessionCount` is a
   * sub-select, which Postgres only evaluates for the few rows that survive the LIMIT.
   */
  async listTopEventsByRegistrations(
    organizerId: string,
    limit: number,
  ): Promise<OrganizerTopEventRow[]> {
    const registrationStats = db
      .select({
        eventId: eventRegistrationsTable.eventId,
        registered: sql<number>`count(*)::int`.as("registered_count"),
      })
      .from(eventRegistrationsTable)
      .innerJoin(
        eventsTable,
        eq(eventsTable.id, eventRegistrationsTable.eventId),
      )
      .where(
        and(
          ownEvents(organizerId),
          eq(eventRegistrationsTable.status, "registered"),
        ),
      )
      .groupBy(eventRegistrationsTable.eventId)
      .as("registration_stats");

    const registered = sql<number>`coalesce(${registrationStats.registered}, 0)`;
    const sessionCount = sql<number>`(
      select count(*)::int from ${sessionsTable}
      where ${sessionsTable.eventId} = ${eventsTable.id}
    )`;

    const rows = await db
      .select({
        id: eventsTable.id,
        slug: eventsTable.slug,
        title: eventsTable.title,
        status: eventsTable.status,
        startAt: eventsTable.startAt,
        endAt: eventsTable.endAt,
        timezone: eventsTable.timezone,
        city: venuesTable.city,
        ticketPrice: eventsTable.ticketPrice,
        currency: eventsTable.currency,
        capacity: eventsTable.capacity,
        registered,
        sessionCount,
      })
      .from(eventsTable)
      // LEFT joins: a draft without a venue, or an event nobody registered for, must stay in.
      .leftJoin(venuesTable, eq(venuesTable.id, eventsTable.venueId))
      .leftJoin(
        registrationStats,
        eq(registrationStats.eventId, eventsTable.id),
      )
      .where(ownEvents(organizerId))
      .orderBy(
        desc(registered),
        desc(eventsTable.startAt),
        desc(eventsTable.id),
      )
      .limit(limit);
    return rows;
  },

  //* The analytics widgets. `from` is included and `to` is excluded: the service turns the
  // organizer's first and last IST day into the midnight that starts the first day and the
  // midnight that starts the day after the last one.

  /**
   * Ticket sales per day (IST) for payments CONFIRMED in the range: the price of the event tickets
   * (the platform fee is not the organizer's, so it is left out) and how many tickets. Gross: a
   * ticket that was refunded later still counts on the day it was paid. Event tickets only, not
   * session seats. A day with no sale has no row (the service fills it with zeros).
   */
  async sumTicketSalesByDay(
    organizerId: string,
    from: Date,
    to: Date,
  ): Promise<{ date: string; amountCents: number; tickets: number }[]> {
    const day = dayOf(paymentsTable.paidAt);
    return db
      .select({
        date: day,
        amountCents: sql<number>`coalesce(sum(${paymentsTable.itemAmount}), 0)::int`,
        tickets: sql<number>`count(*)::int`,
      })
      .from(paymentsTable)
      .where(
        and(
          eq(paymentsTable.organizerId, organizerId),
          eq(paymentsTable.kind, "event_ticket"),
          // paid_at is set exactly when the money was received, so this also leaves out the
          // pending, failed and cancelled payments.
          gte(paymentsTable.paidAt, from),
          lt(paymentsTable.paidAt, to),
        ),
      )
      .groupBy(day);
  },

  /**
   * Registered against checked in, for the organizer's published events that STARTED in the range
   * and have already begun (`now`), the most recent `limit` first. An event with no registration
   * is still listed, with zeros. A person who checked in on two days counts once: the check is
   * "has at least one check-in", which cannot multiply the row the way a join to check-ins would.
   */
  async countAttendanceByEvent(
    organizerId: string,
    from: Date,
    to: Date,
    now: Date,
    limit: number,
  ): Promise<
    { id: string; title: string; registered: number; attended: number }[]
  > {
    const registered = sql<number>`count(${eventRegistrationsTable.id})::int`;
    const attended = sql<number>`(count(${eventRegistrationsTable.id}) filter (where exists (
      select 1 from ${eventCheckInsTable}
      where ${eventCheckInsTable.registrationId} = ${eventRegistrationsTable.id}
    )))::int`;
    return db
      .select({
        id: eventsTable.id,
        title: eventsTable.title,
        registered,
        attended,
      })
      .from(eventsTable)
      .leftJoin(
        eventRegistrationsTable,
        and(
          eq(eventRegistrationsTable.eventId, eventsTable.id),
          eq(eventRegistrationsTable.status, "registered"),
        ),
      )
      .where(
        and(
          ownEvents(organizerId),
          eq(eventsTable.status, "published"),
          gte(eventsTable.startAt, from),
          lt(eventsTable.startAt, to),
          lt(eventsTable.startAt, now),
        ),
      )
      .groupBy(eventsTable.id)
      .orderBy(desc(eventsTable.startAt), desc(eventsTable.id))
      .limit(limit);
  },

  /**
   * People who voted, per poll, for the polls of the organizer's events that OPENED in the range
   * (a draft has no votes), most voters first. A poll nobody voted in is left out. A person who
   * picked two options of a multiple-choice poll counts once (`count(distinct user_id)`).
   */
  async countVotersByPoll(
    organizerId: string,
    from: Date,
    to: Date,
  ): Promise<{ id: string; question: string; voters: number }[]> {
    const voters = sql<number>`count(distinct ${pollVotesTable.userId})::int`;
    return db
      .select({ id: pollsTable.id, question: pollsTable.question, voters })
      .from(pollsTable)
      .innerJoin(sessionsTable, eq(sessionsTable.id, pollsTable.sessionId))
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .innerJoin(pollVotesTable, eq(pollVotesTable.pollId, pollsTable.id))
      .where(
        and(
          ownEvents(organizerId),
          inArray(pollsTable.status, ["open", "closed"]),
          gte(pollsTable.openedAt, from),
          lt(pollsTable.openedAt, to),
        ),
      )
      .groupBy(pollsTable.id)
      .orderBy(desc(voters), pollsTable.id)
      .limit(ANALYTICS_POLL_QUERY_LIMIT);
  },
};

export type OrganizerDashboardRepository = typeof organizerDashboardRepository;
