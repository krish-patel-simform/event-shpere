import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../../core/http/errors";
import {
  MAX_PLANNABLE_SESSIONS,
  type AgendaDateQuery,
  type AgendaItemDto,
  type PlannableSessionDto,
  type PlannableSessionsQuery,
} from "../schemas/agenda.schemas";
import { clashGroups } from "../utils/agenda-plan";
import { planningWindow } from "../utils/agenda-search";
import { dayStart } from "../utils/agenda-time";
import {
  isEventEnded,
  toAgendaItemDto,
  toPlannableSessionDto,
} from "./agenda.dto";
import {
  agendaRepository,
  type AgendaRepository,
  type AgendaSessionRow,
  type DbTransaction,
} from "./agenda.repository";

/** Who is asking: the signed-in user from the access token. */
export type AgendaActor = Pick<CurrentUser, "id">;

export type AgendaServiceDeps = {
  repository: AgendaRepository;
  now?: () => Date;
};

const SESSION_NOT_FOUND = "Session not found";
const NOT_IN_AGENDA = "This session is not in your agenda";
const MS_PER_DAY = 86_400_000;

/** The moments an IST day starts and ends: [start, end). */
function dayBounds(key: string): { from: Date; to: Date } {
  const from = new Date(dayStart(key));
  return { from, to: new Date(from.getTime() + MS_PER_DAY) };
}

/**
 * The personal agenda (AGD-1, AGD-2, AGD-3). A person plans sessions of any events; the agenda
 * holds no seat. Every method works on the signed-in user's own rows: the user id comes from the
 * login and goes into every query, so there is no way to ask for someone else's agenda.
 *
 * - every change (add, remove, reorder) needs a standing seat in THE SESSION (409
 *   SESSION_REGISTRATION_REQUIRED). Booking a seat needs the event's ticket, so the event is
 *   covered and is not checked on its own.
 * - add: a published, not-cancelled session that is not over yet; adding twice is not an error.
 * - remove / reorder: only while the session's event has not ended (after it, the agenda is kept
 *   for reference).
 * - reorder: the sessions of ONE clash group (overlapping sessions), first choice first. Positions
 *   are written in one transaction.
 */
export function createAgendaService(deps: AgendaServiceDeps) {
  const { repository } = deps;
  const now = deps.now ?? (() => new Date());

  function assertEventNotEnded(row: AgendaSessionRow, at: Date) {
    if (isEventEnded(row, at)) {
      throw new ConflictError(
        "EVENT_ENDED",
        "The event has ended: your agenda for it can no longer be changed",
      );
    }
  }

  /**
   * Adding a session and ranking a clash group need a standing seat in the session (which already
   * needs the event's ticket). Removing a session does not.
   */
  function assertBooked(booked: boolean) {
    if (!booked) {
      throw new ConflictError(
        "SESSION_REGISTRATION_REQUIRED",
        "Book a seat in this session to change your agenda for it",
      );
    }
  }

  return {
    /**
     * The person's agenda across all events, in agenda order: one UTC day with `date`, the whole
     * agenda without it.
     */
    async listAgenda(
      query: AgendaDateQuery,
      actor: AgendaActor,
    ): Promise<AgendaItemDto[]> {
      const at = now();
      const day = query.date ? dayBounds(query.date) : undefined;
      const rows = day
        ? await repository.listAgendaBetween(actor.id, day.from, day.to)
        : await repository.listAgenda(actor.id);
      return rows.map((row) => toAgendaItemDto(row, at));
    },

    /**
     * What goes into the person's calendar: the first choice of every group of overlapping
     * sessions. Backups and cancelled sessions are left out. It is the rule of the "Download
     * calendar file" button (`exportableSessions`), so both always send the same sessions.
     */
    async listFirstChoices(actor: AgendaActor): Promise<AgendaItemDto[]> {
      const at = now();
      const rows = await repository.listAgenda(actor.id);
      const items = rows.map((row) => toAgendaItemDto(row, at));
      // The rows are already in agenda order, so that order is the rank inside a group.
      return clashGroups(
        items,
        items.map((item) => item.id),
      ).map((group) => group[0]);
    },

    /**
     * Puts a session in the agenda. `created` is false when it was already there (the item is
     * answered all the same). A draft session or event is a 404, as if it did not exist.
     */
    async addToAgenda(
      sessionId: string,
      actor: AgendaActor,
    ): Promise<{ item: AgendaItemDto; created: boolean }> {
      const at = now();
      const context = await repository.findSessionContext(actor.id, sessionId);
      if (
        !context ||
        context.sessionStatus === "draft" ||
        context.eventStatus === "draft" ||
        !context.startAt ||
        !context.endAt
      ) {
        throw new NotFoundError(SESSION_NOT_FOUND);
      }
      assertBooked(context.sessionBooked);
      if (
        context.sessionStatus === "cancelled" ||
        context.eventStatus === "cancelled"
      ) {
        throw new ConflictError(
          "SESSION_CANCELLED",
          "This session has been cancelled",
        );
      }
      if (
        at.getTime() > context.eventEndAt.getTime() ||
        at.getTime() >= context.endAt.getTime()
      ) {
        throw new ConflictError("SESSION_OVER", "This session is already over");
      }

      const created = await repository.insertItem(actor.id, sessionId);
      const row = await repository.findAgendaItem(actor.id, sessionId);
      // Removed again between the two statements: as if the add never happened.
      if (!row) throw new NotFoundError(NOT_IN_AGENDA);
      return { item: toAgendaItemDto(row, at), created };
    },

    /**
     * Takes a session out of the agenda. 404 when it is not in it; 409 once its event has ended.
     * It does NOT need a seat: a person whose seat is gone must still be able to clear the session
     * from their plan (a leftover row would otherwise stay their first choice and block the
     * sessions behind it).
     */
    async removeFromAgenda(
      sessionId: string,
      actor: AgendaActor,
    ): Promise<void> {
      const row = await repository.findAgendaItem(actor.id, sessionId);
      if (!row) throw new NotFoundError(NOT_IN_AGENDA);
      assertEventNotEnded(row, now());
      const removed = await repository.deleteItem(actor.id, sessionId);
      if (!removed) throw new NotFoundError(NOT_IN_AGENDA);
    },

    /**
     * Called by the registrations feature INSIDE its cancel transaction, when the person gives up
     * their seat in a session: the session leaves their agenda with it, so it cannot stay the first
     * choice of its clash group (and in their Google Calendar) while the seat is gone. Nothing
     * happens when it was not in the agenda. `tx` is the caller's, so seat and row go together or
     * not at all.
     */
    async dropSessionAfterSeatCancel(
      sessionId: string,
      actor: AgendaActor,
      tx: DbTransaction,
    ): Promise<void> {
      await repository.deleteItem(actor.id, sessionId, tx);
    },

    /** The same for a cancelled ticket: every seat of the event goes, so every session of it leaves. */
    async dropEventSessionsAfterTicketCancel(
      eventId: string,
      actor: AgendaActor,
      tx: DbTransaction,
    ): Promise<void> {
      await repository.deleteItemsOfEvent(actor.id, eventId, tx);
    },

    /**
     * Ranks the sessions of one clash group: the first id becomes the first choice. The ids must
     * be exactly the members of one group of overlapping sessions of the person's agenda (a
     * session missing from it, or a set that is not one whole group, is refused). Returns the
     * group in its new order.
     */
    async reorderAgenda(
      sessionIds: readonly string[],
      actor: AgendaActor,
    ): Promise<AgendaItemDto[]> {
      const at = now();
      return repository.transaction(async (tx) => {
        // Locked first, so the groups below are the groups the write will see.
        await repository.lockAgenda(actor.id, tx);
        const rows = await repository.listAgenda(actor.id, tx);
        const byId = new Map(rows.map((row) => [row.sessionId, row]));

        const chosen = sessionIds.map((id) => byId.get(id));
        if (chosen.some((row) => row === undefined)) {
          throw new NotFoundError(NOT_IN_AGENDA);
        }
        const asked = chosen as AgendaSessionRow[];
        for (const row of asked) {
          assertBooked(row.myBooked);
          assertEventNotEnded(row, at);
        }

        const items = rows.map((row) => toAgendaItemDto(row, at));
        const group = clashGroups(
          items,
          items.map((item) => item.id),
        ).find(
          (members) =>
            members.length === sessionIds.length &&
            members.every((member) => sessionIds.includes(member.id)),
        );
        if (!group) {
          throw new ConflictError(
            "NOT_A_CLASH_GROUP",
            "These sessions are not one group of overlapping sessions",
          );
        }

        await repository.setPositions(actor.id, sessionIds, tx);

        const itemById = new Map(items.map((item) => [item.id, item]));
        return sessionIds.map((id, index) => ({
          ...(itemById.get(id) as AgendaItemDto),
          position: index + 1,
        }));
      });
    },

    /**
     * The sessions the person can still plan (see `plannableSessionsQuery`): events they are
     * registered for that have not ended, sessions not over, from today to a month ahead.
     */
    async listPlannableSessions(
      query: PlannableSessionsQuery,
      actor: AgendaActor,
    ): Promise<PlannableSessionDto[]> {
      const at = now();
      const window = planningWindow(at.toISOString());

      let from = dayBounds(window.from).from;
      let to = dayBounds(window.to).to;
      if (query.date !== undefined) {
        if (query.date < window.from || query.date > window.to) {
          throw new ValidationError(
            `Date must be between ${window.from} and ${window.to}`,
            { date: [`Pick a day from ${window.from} to ${window.to}`] },
          );
        }
        ({ from, to } = dayBounds(query.date));
      }

      const rows = await repository.listPlannable(actor.id, {
        from,
        to,
        now: at,
        search: query.q,
        limit: MAX_PLANNABLE_SESSIONS,
      });
      return rows.map((row) => toPlannableSessionDto(row, at));
    },
  };
}

export type AgendaService = ReturnType<typeof createAgendaService>;

export const agendaService = createAgendaService({
  repository: agendaRepository,
});
