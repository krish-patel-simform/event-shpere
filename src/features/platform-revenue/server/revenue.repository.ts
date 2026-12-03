import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  isNotNull,
  lt,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  organizerProfilesTable,
  paymentsTable,
  platformFeeSettingsTable,
  refundsTable,
  usersTable,
} from "../../../db/schemas";

/**
 * The only code of platform-revenue that reads the database. It answers for the WHOLE platform (the
 * admin's view), so no query is limited to one organizer; the permission (PAYMENT_VIEW_ALL) is
 * checked by the route. Money is USD only (older INR rows are left out of every total, not
 * converted). Nothing here calls Stripe, and nothing here lists transactions: the Transactions tab
 * is Stripe's own ledger, read by the gateway.
 *
 * - A payment counts once it is paid (`paid_at` is set: succeeded, partially refunded or refunded)
 *   and is placed on the day it was paid.
 * - A refund counts once Stripe confirmed it (`status = 'succeeded'`) and is placed on the day it
 *   was made, which may be a different day (and range) than its payment.
 * - A range is [start, end): the first moment of its first day to the first moment AFTER its last
 *   day, in India time (see revenue-range.ts).
 */

export type FeeInForce = { cents: number };
export type ScheduledFee = { cents: number; from: Date };

/** The payments of one fee row: the fee changes through `platform_fee_settings`, never in place. */
export type FeeGroupRow = {
  feeSettingId: string;
  feeCents: number;
  effectiveFrom: Date;
  count: number;
  volumeCents: number;
};

export type PaymentDayRow = { day: string; count: number; feesCents: number };

export type RefundRow = {
  amount: number;
  itemAmount: number;
  feeAmount: number;
  organizerId: string;
};

export type OrganizerPaymentRow = {
  organizerId: string;
  name: string;
  owner: string;
  payments: number;
  volumeCents: number;
  feesCents: number;
};

// ---- Expressions shared by the queries ------------------------------------------------------------

/** The India calendar day a payment was paid on. */
const paidDay = sql<string>`to_char(${paymentsTable.paidAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;

/** USD payments paid inside the range. */
function paidIn(start: Date, end: Date): SQL {
  return and(
    eq(paymentsTable.currency, "USD"),
    isNotNull(paymentsTable.paidAt),
    gte(paymentsTable.paidAt, start),
    lt(paymentsTable.paidAt, end),
  ) as SQL;
}

/** USD refunds Stripe confirmed, made inside the range. */
function refundedIn(start: Date, end: Date): SQL {
  return and(
    eq(paymentsTable.currency, "USD"),
    eq(refundsTable.status, "succeeded"),
    isNotNull(refundsTable.refundedAt),
    gte(refundsTable.refundedAt, start),
    lt(refundsTable.refundedAt, end),
  ) as SQL;
}

export const revenueRepository = {
  /** The fee in force now (the newest row that has started), or null when none was ever set. */
  async findFeeInForce(now: Date): Promise<FeeInForce | null> {
    const [row] = await db
      .select({ cents: platformFeeSettingsTable.feeAmount })
      .from(platformFeeSettingsTable)
      .where(
        and(
          eq(platformFeeSettingsTable.currency, "USD"),
          lte(platformFeeSettingsTable.effectiveFrom, now),
        ),
      )
      .orderBy(desc(platformFeeSettingsTable.effectiveFrom))
      .limit(1);
    return row ?? null;
  },

  /** The next fee that has been set but has not started yet, or null. */
  async findScheduledFee(now: Date): Promise<ScheduledFee | null> {
    const [row] = await db
      .select({
        cents: platformFeeSettingsTable.feeAmount,
        from: platformFeeSettingsTable.effectiveFrom,
      })
      .from(platformFeeSettingsTable)
      .where(
        and(
          eq(platformFeeSettingsTable.currency, "USD"),
          gt(platformFeeSettingsTable.effectiveFrom, now),
        ),
      )
      .orderBy(asc(platformFeeSettingsTable.effectiveFrom))
      .limit(1);
    return row ?? null;
  },

  /** The paid payments of the range grouped by the fee row they used, oldest fee first. */
  async listFeeGroups(start: Date, end: Date): Promise<FeeGroupRow[]> {
    return db
      .select({
        feeSettingId: paymentsTable.platformFeeSettingId,
        feeCents: paymentsTable.platformFeeAmount,
        effectiveFrom: platformFeeSettingsTable.effectiveFrom,
        count: sql<number>`count(*)::int`,
        volumeCents: sql<number>`coalesce(sum(${paymentsTable.totalAmount}), 0)::int`,
      })
      .from(paymentsTable)
      .innerJoin(
        platformFeeSettingsTable,
        eq(platformFeeSettingsTable.id, paymentsTable.platformFeeSettingId),
      )
      .where(paidIn(start, end))
      .groupBy(
        paymentsTable.platformFeeSettingId,
        paymentsTable.platformFeeAmount,
        platformFeeSettingsTable.effectiveFrom,
      )
      .orderBy(asc(platformFeeSettingsTable.effectiveFrom));
  },

  /** Payments and the fees on them, per India day. */
  async listPaymentDays(start: Date, end: Date): Promise<PaymentDayRow[]> {
    return db
      .select({
        day: paidDay.as("day"),
        count: sql<number>`count(*)::int`.as("count"),
        feesCents:
          sql<number>`coalesce(sum(${paymentsTable.platformFeeAmount}), 0)::int`.as(
            "fees_cents",
          ),
      })
      .from(paymentsTable)
      .where(paidIn(start, end))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
  },

  /** Every confirmed refund made in the range, one row each (the service splits price and fee). */
  async listRefunds(start: Date, end: Date): Promise<RefundRow[]> {
    return db
      .select({
        amount: refundsTable.amount,
        itemAmount: paymentsTable.itemAmount,
        feeAmount: paymentsTable.platformFeeAmount,
        organizerId: paymentsTable.organizerId,
      })
      .from(refundsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
      .where(refundedIn(start, end));
  },

  /** Per organizer: payments, volume and fees collected in the range. */
  async listOrganizerPayments(
    start: Date,
    end: Date,
  ): Promise<OrganizerPaymentRow[]> {
    return db
      .select({
        organizerId: paymentsTable.organizerId,
        name: organizerProfilesTable.organizationName,
        owner:
          sql<string>`${usersTable.firstName} || ' ' || ${usersTable.lastName}`.as(
            "owner",
          ),
        payments: sql<number>`count(*)::int`,
        volumeCents: sql<number>`coalesce(sum(${paymentsTable.totalAmount}), 0)::int`,
        feesCents: sql<number>`coalesce(sum(${paymentsTable.platformFeeAmount}), 0)::int`,
      })
      .from(paymentsTable)
      .innerJoin(
        organizerProfilesTable,
        eq(organizerProfilesTable.id, paymentsTable.organizerId),
      )
      .innerJoin(usersTable, eq(usersTable.id, organizerProfilesTable.userId))
      .where(paidIn(start, end))
      .groupBy(
        paymentsTable.organizerId,
        organizerProfilesTable.organizationName,
        usersTable.firstName,
        usersTable.lastName,
      );
  },
};

export type RevenueRepository = typeof revenueRepository;
