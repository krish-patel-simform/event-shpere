import "server-only";
import { and, eq, gte, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventRegistrationsTable,
  eventsTable,
  organizerProfilesTable,
  paymentsTable,
  refundsTable,
  sessionRegistrationsTable,
  sessionsTable,
} from "../../../db/schemas";

/**
 * The only code of earnings that reads the database for the organizer's money. Every query starts
 * from the organizer: their id is part of the WHERE, never a check afterwards, so another
 * organizer's rows can never be counted. Money is USD only (older INR rows are left out of money
 * totals, not converted). Nothing here calls Stripe.
 *
 * - A payment counts once it is paid (`paid_at` is set: succeeded, partially refunded or refunded)
 *   and is placed on the day it was paid.
 * - A refund counts once Stripe confirmed it (`status = 'succeeded'`) and is placed on the day it
 *   was made, which may be a different day (and period) than the payment.
 */

export type SalesDayRow = { day: string; count: number; salesCents: number };

export type EventSalesRow = {
  eventId: string;
  title: string;
  tickets: number;
  seats: number;
  salesCents: number;
};

/** One succeeded refund with what is needed to split it into price and fee. */
export type RefundRow = {
  refundedAt: Date;
  amount: number;
  itemAmount: number;
  feeAmount: number;
  eventId: string;
  eventTitle: string;
};

/** An event ticket reaches its event through its registration, a seat through its session. */
const itemEventId = sql<string>`coalesce(${eventRegistrationsTable.eventId}, ${sessionsTable.eventId})`;

/** The India calendar day a payment was paid on. */
const paidDay = sql<string>`to_char(${paymentsTable.paidAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;

/** The organizer's USD payments that were paid, inside the period (an open side is left out). */
function paidIn(organizerId: string, from: Date | null, to: Date | null): SQL {
  return and(
    eq(paymentsTable.organizerId, organizerId),
    eq(paymentsTable.currency, "USD"),
    isNotNull(paymentsTable.paidAt),
    from ? gte(paymentsTable.paidAt, from) : undefined,
    to ? lt(paymentsTable.paidAt, to) : undefined,
  ) as SQL;
}

/** The organizer profile of a signed-in user, or null for a user who is not an organizer. */
async function findOrganizerId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: organizerProfilesTable.id })
    .from(organizerProfilesTable)
    .where(eq(organizerProfilesTable.userId, userId))
    .limit(1);
  return row?.id ?? null;
}

/** Payments per India day: how many, and the sum of their prices. */
async function listSalesByDay(
  organizerId: string,
  from: Date | null,
  to: Date | null,
): Promise<SalesDayRow[]> {
  return db
    .select({
      day: paidDay.as("day"),
      count: sql<number>`count(*)::int`.as("count"),
      salesCents:
        sql<number>`coalesce(sum(${paymentsTable.itemAmount}), 0)::int`.as(
          "sales_cents",
        ),
    })
    .from(paymentsTable)
    .where(paidIn(organizerId, from, to))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
}

/** Payments per event: tickets and seats sold and the sum of their prices. */
async function listSalesByEvent(
  organizerId: string,
  from: Date | null,
  to: Date | null,
): Promise<EventSalesRow[]> {
  return db
    .select({
      eventId: eventsTable.id,
      title: eventsTable.title,
      tickets:
        sql<number>`(count(*) filter (where ${paymentsTable.kind}::text = 'event_ticket'))::int`.as(
          "tickets",
        ),
      seats:
        sql<number>`(count(*) filter (where ${paymentsTable.kind}::text = 'session_seat'))::int`.as(
          "seats",
        ),
      salesCents:
        sql<number>`coalesce(sum(${paymentsTable.itemAmount}), 0)::int`.as(
          "sales_cents",
        ),
    })
    .from(paymentsTable)
    .leftJoin(
      eventRegistrationsTable,
      eq(eventRegistrationsTable.id, paymentsTable.eventRegistrationId),
    )
    .leftJoin(
      sessionRegistrationsTable,
      eq(sessionRegistrationsTable.id, paymentsTable.sessionRegistrationId),
    )
    .leftJoin(
      sessionsTable,
      eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
    )
    .innerJoin(eventsTable, eq(eventsTable.id, itemEventId))
    .where(paidIn(organizerId, from, to))
    .groupBy(eventsTable.id, eventsTable.title);
}

/**
 * Every confirmed refund made inside the period, one row each. The service splits each into price
 * and fee with `splitRefund` (one rule for the whole app), so the SQL does not repeat it.
 */
async function listRefunds(
  organizerId: string,
  from: Date | null,
  to: Date | null,
): Promise<RefundRow[]> {
  const rows = await db
    .select({
      refundedAt: refundsTable.refundedAt,
      amount: refundsTable.amount,
      itemAmount: paymentsTable.itemAmount,
      feeAmount: paymentsTable.platformFeeAmount,
      eventId: eventsTable.id,
      eventTitle: eventsTable.title,
    })
    .from(refundsTable)
    .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
    .leftJoin(
      eventRegistrationsTable,
      eq(eventRegistrationsTable.id, paymentsTable.eventRegistrationId),
    )
    .leftJoin(
      sessionRegistrationsTable,
      eq(sessionRegistrationsTable.id, paymentsTable.sessionRegistrationId),
    )
    .leftJoin(
      sessionsTable,
      eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
    )
    .innerJoin(eventsTable, eq(eventsTable.id, itemEventId))
    .where(
      and(
        eq(paymentsTable.organizerId, organizerId),
        eq(paymentsTable.currency, "USD"),
        eq(refundsTable.status, "succeeded"),
        isNotNull(refundsTable.refundedAt),
        from ? gte(refundsTable.refundedAt, from) : undefined,
        to ? lt(refundsTable.refundedAt, to) : undefined,
      ),
    );
  return rows.flatMap((row) =>
    row.refundedAt ? [{ ...row, refundedAt: row.refundedAt }] : [],
  );
}

/** Every paid payment plus every confirmed refund of the organizer, all time (the tab count). */
async function countTransactions(organizerId: string): Promise<number> {
  const [[payments], [refunds]] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(paymentsTable)
      .where(paidIn(organizerId, null, null)),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(refundsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
      .where(
        and(
          eq(paymentsTable.organizerId, organizerId),
          eq(paymentsTable.currency, "USD"),
          eq(refundsTable.status, "succeeded"),
        ),
      ),
  ]);
  return (payments?.total ?? 0) + (refunds?.total ?? 0);
}

export const earningsRepository = {
  findOrganizerId,
  listSalesByDay,
  listSalesByEvent,
  listRefunds,
  countTransactions,
};

export type EarningsRepository = typeof earningsRepository;
