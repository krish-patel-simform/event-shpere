import "server-only";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  heldEventSeat as heldSeat,
  heldSessionSeat,
} from "../../../db/seat-holds";
import {
  eventRegistrationsTable,
  sessionRegistrationsTable,
} from "../../../db/schemas";
import type { DbTransaction } from "./payment-checkout.repository";

/**
 * THE ONE definition of "a seat", shared by registering (registrations feature), by the payment
 * webhook and by the public event page, so they can never disagree about whether the last seat is
 * free. It lives here because a HELD seat is a payment concept: the hold is the pending payment's
 * `expires_at`.
 */
export const eventSeatsRepository = {
  /**
   * Seats taken for an event at `at`: every `registered` registration, plus every held one (see
   * `heldSeat`), but ONLY standard tickets. A complimentary ticket (a speaker's) never takes a
   * seat, so it is not counted: a full event still lets its speakers in.
   *
   * `excludeRegistrationId` leaves one registration out: the webhook asks "is there room for THIS
   * one?" and must not count the registration it is deciding about.
   *
   * Run it inside the transaction that holds the event lock, or two callers can both see room.
   */
  async countSeatsTaken(
    tx: DbTransaction,
    eventId: string,
    at: Date,
    options: { excludeRegistrationId?: string } = {},
  ): Promise<number> {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(eventRegistrationsTable)
      .where(
        and(
          eq(eventRegistrationsTable.eventId, eventId),
          eq(eventRegistrationsTable.ticketKind, "standard"),
          options.excludeRegistrationId
            ? ne(eventRegistrationsTable.id, options.excludeRegistrationId)
            : undefined,
          or(eq(eventRegistrationsTable.status, "registered"), heldSeat(at)),
        ),
      );
    return row?.n ?? 0;
  },

  /**
   * Seats taken in one session at `at`: every `registered` seat plus every held one. The same rule
   * as `countSeatsTaken`, for a session (the hall's capacity is the limit). Run it inside the
   * transaction that holds the EVENT lock (booking a session takes it too).
   *
   * `excludeRegistrationId` leaves one seat out, for the webhook's "is there room for THIS one?".
   */
  async countSessionSeatsTaken(
    tx: DbTransaction,
    sessionId: string,
    at: Date,
    options: { excludeRegistrationId?: string } = {},
  ): Promise<number> {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(sessionRegistrationsTable)
      .where(
        and(
          eq(sessionRegistrationsTable.sessionId, sessionId),
          options.excludeRegistrationId
            ? ne(sessionRegistrationsTable.id, options.excludeRegistrationId)
            : undefined,
          or(
            eq(sessionRegistrationsTable.status, "registered"),
            heldSessionSeat(at),
          ),
        ),
      );
    return row?.n ?? 0;
  },

  /**
   * How many seats are HELD right now for each of these events, for the public pages ("2 seats held
   * by people who are paying"). One grouped query for the whole page of events. An event with no
   * held seat is simply absent from the map: read it with `?? 0`. A display figure: it takes no
   * lock, and registering still decides with `countSeatsTaken`.
   */
  async countHeldByEvent(
    eventIds: string[],
    at: Date,
  ): Promise<Map<string, number>> {
    if (eventIds.length === 0) return new Map();
    const rows = await db
      .select({
        eventId: eventRegistrationsTable.eventId,
        n: sql<number>`count(*)::int`,
      })
      .from(eventRegistrationsTable)
      .where(
        and(inArray(eventRegistrationsTable.eventId, eventIds), heldSeat(at)),
      )
      .groupBy(eventRegistrationsTable.eventId);
    return new Map(rows.map((row) => [row.eventId, row.n]));
  },
};

export type EventSeatsRepository = typeof eventSeatsRepository;
