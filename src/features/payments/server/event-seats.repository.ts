import "server-only";
import { and, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { eventRegistrationsTable, paymentsTable } from "../../../db/schemas";
import type { DbTransaction } from "./payment-checkout.repository";

/**
 * A seat that is HELD while its buyer pays: a `pending_payment` registration whose payment is still
 * `pending` and whose hold has not ended at `at`. Written once and used by the seat count and by
 * the held-seat count below, so "held" can never mean two things. A hold that has ended no longer
 * matches even before anything released it (lazy release), so the seat is free the moment the
 * hold runs out.
 */
function heldSeat(at: Date): SQL {
  return sql`(${eventRegistrationsTable.status} = 'pending_payment' and exists (
    select 1 from ${paymentsTable}
    where ${paymentsTable.eventRegistrationId} = ${eventRegistrationsTable.id}
      and ${paymentsTable.status} = 'pending'
      and ${paymentsTable.expiresAt} > ${at.toISOString()}::timestamptz
  ))`;
}

/**
 * THE ONE definition of "a seat", shared by registering (registrations feature), by the payment
 * webhook and by the public event page, so they can never disagree about whether the last seat is
 * free. It lives here because a HELD seat is a payment concept: the hold is the pending payment's
 * `expires_at`.
 */
export const eventSeatsRepository = {
  /**
   * Seats taken for an event at `at`: every `registered` registration, plus every held one (see
   * `heldSeat`).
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
          options.excludeRegistrationId
            ? ne(eventRegistrationsTable.id, options.excludeRegistrationId)
            : undefined,
          or(eq(eventRegistrationsTable.status, "registered"), heldSeat(at)),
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
