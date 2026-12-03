import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { db } from "../../../db/dbClient";
import {
  eventRegistrationsTable,
  eventsTable,
  organizerProfilesTable,
  paymentsTable,
  refundsTable,
  sessionRegistrationsTable,
  sessionsTable,
  usersTable,
  type Payment,
  type Refund,
} from "../../../db/schemas";
import type {
  HistoryItemKind,
  HistoryLineStatus,
  PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";
import {
  containsPattern,
  lineStatusesFor,
  periodRange,
  twelveMonthsBefore,
} from "../utils/payment-history-filters";
import { parseDbTimestamp } from "../utils/parse-db-timestamp";

/**
 * The only code of payment-history that reads the database. Every query starts from the buyer: the
 * user id is part of the lookup, never a check afterwards, so someone else's id and an unknown id
 * are the same answer (nothing / null, and the route answers 404).
 *
 * The history list merges two tables: each payment is a line and each refund is a line. Both are
 * selected with the same columns, joined with `unionAll`, and the union is used as a subquery
 * ("lines"), so the filters, the order and the page are applied to the merged list in SQL, and
 * the count and the rows use exactly the same filters.
 */

/** A payment counts as paid once the verified webhook confirmed it (and stays so after a refund). */
const PAID_STATUSES = ["succeeded", "partially_refunded", "refunded"] as const;

export type HistoryLine = {
  id: string;
  kind: "payment" | "refund";
  occurredAt: Date;
  title: string;
  itemKind: HistoryItemKind;
  eventTitle: string | null;
  status: HistoryLineStatus;
  amount: number;
  priceAmount: number | null;
  feeAmount: number | null;
  refundReason: Refund["reason"] | null;
  refundedAmount: number | null;
  refundedAt: Date | null;
  pendingRefundAmount: number | null;
  failureReason: string | null;
};

export type HistorySummary = {
  paidAmount: number;
  paymentCount: number;
  refundedAmount: number;
  refundCount: number;
  refundInProgressAmount: number;
  refundInProgressCount: number;
  failedAttemptCount: number;
};

export type WaitingHold = {
  paymentId: string;
  title: string;
  eventSlug: string;
  holdEndsAt: Date;
};

/** A payment with what it was for, who is owed and who paid. */
export type PaymentWithItem = {
  payment: Payment;
  title: string;
  eventTitle: string | null;
  organizerName: string;
  buyerFirstName: string;
  buyerLastName: string;
  buyerEmail: string;
};

export type RefundWithPayment = { refund: Refund; payment: Payment };

// ---- Expressions shared by the list and the receipts -----------------------------------------

/** What an item is called: a session seat's session, otherwise the event. */
const itemTitle = sql<string>`coalesce(${sessionsTable.title}, ${eventsTable.title})`;
/** For a session seat only: the event it belongs to. */
const itemEventTitle = sql<
  string | null
>`case when ${paymentsTable.kind}::text = 'session_seat' then ${eventsTable.title} end`;
/** An event ticket reaches its event through its registration, a seat through its session. */
const itemEventId = sql`coalesce(${eventRegistrationsTable.eventId}, ${sessionsTable.eventId})`;

/** When money went back: a refund of this payment that Stripe confirmed. */
const lastRefundedAt = sql<Date | string | null>`(
  select max(${refundsTable.refundedAt}) from ${refundsTable}
  where ${refundsTable.paymentId} = ${paymentsTable.id} and ${refundsTable.status} = 'succeeded'
)`;
/** A refund of this payment that was asked for and not confirmed yet. */
const pendingRefundAmount = sql<number | null>`(
  select ${refundsTable.amount} from ${refundsTable}
  where ${refundsTable.paymentId} = ${paymentsTable.id} and ${refundsTable.status} = 'pending'
  limit 1
)`;
const hasPendingRefund = sql`exists (
  select 1 from ${refundsTable}
  where ${refundsTable.paymentId} = ${paymentsTable.id} and ${refundsTable.status} = 'pending'
)`;

/**
 * Every payment of the buyer that belongs in the history: paid ones, and ones a declined card
 * ended (cancelled, or a hold that ran out, with a failure reason). A payment abandoned with no
 * failure is not listed, and one still being paid is the "waiting" banner, not a line.
 */
function paymentLines(userId: string, now: Date) {
  return db
    .select({
      id: sql<string>`${paymentsTable.id}`.as("id"),
      kind: sql<"payment" | "refund">`'payment'::text`.as("kind"),
      occurredAt: sql<
        Date | string
      >`coalesce(${paymentsTable.paidAt}, ${paymentsTable.updatedAt})`.as(
        "occurred_at",
      ),
      title: itemTitle.as("title"),
      itemKind: sql<HistoryItemKind>`${paymentsTable.kind}::text`.as(
        "item_kind",
      ),
      eventTitle: itemEventTitle.as("event_title"),
      status: sql<HistoryLineStatus>`case
        when ${paymentsTable.status} = 'succeeded' and ${hasPendingRefund} then 'refund_in_progress'
        when ${paymentsTable.status} in ('succeeded', 'partially_refunded', 'refunded') then ${paymentsTable.status}::text
        else 'failed'
      end`.as("status"),
      amount: sql<number>`${paymentsTable.totalAmount}`.as("amount"),
      priceAmount: sql<number | null>`${paymentsTable.itemAmount}`.as(
        "price_amount",
      ),
      feeAmount: sql<number | null>`${paymentsTable.platformFeeAmount}`.as(
        "fee_amount",
      ),
      refundReason: sql<Refund["reason"] | null>`null::text`.as(
        "refund_reason",
      ),
      refundedAmount: sql<number | null>`${paymentsTable.refundedAmount}`.as(
        "refunded_amount",
      ),
      refundedAt: lastRefundedAt.as("refunded_at"),
      pendingRefundAmount: pendingRefundAmount.as("pending_refund_amount"),
      failureReason: sql<string | null>`${paymentsTable.failureReason}`.as(
        "failure_reason",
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
    .where(
      and(
        eq(paymentsTable.userId, userId),
        or(
          inArray(paymentsTable.status, [...PAID_STATUSES]),
          and(
            isNotNull(paymentsTable.failureReason),
            or(
              eq(paymentsTable.status, "cancelled"),
              and(
                eq(paymentsTable.status, "pending"),
                lte(paymentsTable.expiresAt, now),
              ),
            ),
          ),
        ),
      ),
    );
}

/** Every refund of a payment of the buyer, whatever its state. Same columns as `paymentLines`. */
function refundLines(userId: string) {
  return db
    .select({
      id: sql<string>`${refundsTable.id}`.as("id"),
      kind: sql<"payment" | "refund">`'refund'::text`.as("kind"),
      occurredAt: sql<
        Date | string
      >`coalesce(${refundsTable.refundedAt}, ${refundsTable.createdAt})`.as(
        "occurred_at",
      ),
      title: itemTitle.as("title"),
      itemKind: sql<HistoryItemKind>`${paymentsTable.kind}::text`.as(
        "item_kind",
      ),
      eventTitle: itemEventTitle.as("event_title"),
      status: sql<HistoryLineStatus>`case ${refundsTable.status}
        when 'pending' then 'refund_processing'
        when 'succeeded' then 'refund_succeeded'
        else 'refund_failed'
      end`.as("status"),
      amount: sql<number>`${refundsTable.amount}`.as("amount"),
      priceAmount: sql<number | null>`null::integer`.as("price_amount"),
      feeAmount: sql<number | null>`null::integer`.as("fee_amount"),
      refundReason: sql<
        Refund["reason"] | null
      >`${refundsTable.reason}::text`.as("refund_reason"),
      refundedAmount: sql<number | null>`null::integer`.as("refunded_amount"),
      refundedAt: sql<Date | string | null>`null::timestamptz`.as(
        "refunded_at",
      ),
      pendingRefundAmount: sql<number | null>`null::integer`.as(
        "pending_refund_amount",
      ),
      failureReason: sql<string | null>`null::text`.as("failure_reason"),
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
    .where(eq(paymentsTable.userId, userId));
}

/** A payment with its item, its organizer and its buyer: the base of a receipt. */
function paymentWithItemQuery() {
  return db
    .select({
      payment: paymentsTable,
      title: itemTitle,
      eventTitle: itemEventTitle,
      organizerName: organizerProfilesTable.organizationName,
      buyerFirstName: usersTable.firstName,
      buyerLastName: usersTable.lastName,
      buyerEmail: usersTable.email,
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
    .innerJoin(
      organizerProfilesTable,
      eq(organizerProfilesTable.id, paymentsTable.organizerId),
    )
    .innerJoin(usersTable, eq(usersTable.id, paymentsTable.userId));
}

export const paymentHistoryRepository = {
  /** One page of the buyer's merged list, newest first, and how many lines match in all. */
  async listLines(
    userId: string,
    query: PaymentHistoryQuery,
    now: Date,
  ): Promise<{ lines: HistoryLine[]; total: number }> {
    const lines = unionAll(paymentLines(userId, now), refundLines(userId)).as(
      "lines",
    );

    const conditions: (SQL | undefined)[] = [];
    if (query.activity === "payments")
      conditions.push(eq(lines.kind, "payment"));
    if (query.activity === "refunds") conditions.push(eq(lines.kind, "refund"));
    if (query.item !== "all") conditions.push(eq(lines.itemKind, query.item));

    const statuses = lineStatusesFor(query.status);
    if (statuses) conditions.push(inArray(lines.status, statuses));

    const { start, end } = periodRange(query, now);
    if (start) conditions.push(gte(lines.occurredAt, start));
    if (end) conditions.push(lte(lines.occurredAt, end));

    const search = query.search?.trim();
    if (search) {
      // The receipt number is the id, so it is searched too. LIKE's default escape is a backslash.
      const pattern = containsPattern(search);
      conditions.push(
        or(
          ilike(lines.title, pattern),
          ilike(lines.eventTitle, pattern),
          ilike(sql`${lines.id}::text`, pattern),
        ),
      );
    }
    const where = and(...conditions);

    const [rows, counted] = await Promise.all([
      db
        .select()
        .from(lines)
        .where(where)
        .orderBy(desc(lines.occurredAt), desc(lines.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(lines)
        .where(where),
    ]);

    return {
      lines: rows.map((row) => ({
        ...row,
        occurredAt: parseDbTimestamp(row.occurredAt),
        refundedAt: row.refundedAt ? parseDbTimestamp(row.refundedAt) : null,
      })),
      total: counted[0]?.total ?? 0,
    };
  },

  /** The figures of the last 12 months, whatever the list's filters say. */
  async summarize(userId: string, now: Date): Promise<HistorySummary> {
    const since = twelveMonthsBefore(now);

    const [paid, failed, refunds] = await Promise.all([
      db
        .select({
          paidAmount: sql<number>`coalesce(sum(${paymentsTable.totalAmount}), 0)::int`,
          paymentCount: sql<number>`count(*)::int`,
        })
        .from(paymentsTable)
        .where(
          and(
            eq(paymentsTable.userId, userId),
            inArray(paymentsTable.status, [...PAID_STATUSES]),
            gte(paymentsTable.paidAt, since),
          ),
        ),
      db
        .select({ failedAttemptCount: sql<number>`count(*)::int` })
        .from(paymentsTable)
        .where(
          and(
            eq(paymentsTable.userId, userId),
            isNotNull(paymentsTable.failureReason),
            gte(paymentsTable.updatedAt, since),
            or(
              eq(paymentsTable.status, "cancelled"),
              and(
                eq(paymentsTable.status, "pending"),
                lte(paymentsTable.expiresAt, now),
              ),
            ),
          ),
        ),
      db
        .select({
          refundedAmount: sql<number>`coalesce(sum(${refundsTable.amount}) filter (where ${refundsTable.status} = 'succeeded' and ${refundsTable.refundedAt} >= ${since}), 0)::int`,
          refundCount: sql<number>`(count(*) filter (where ${refundsTable.status} = 'succeeded' and ${refundsTable.refundedAt} >= ${since}))::int`,
          refundInProgressAmount: sql<number>`coalesce(sum(${refundsTable.amount}) filter (where ${refundsTable.status} = 'pending'), 0)::int`,
          refundInProgressCount: sql<number>`(count(*) filter (where ${refundsTable.status} = 'pending'))::int`,
        })
        .from(refundsTable)
        .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
        .where(eq(paymentsTable.userId, userId)),
    ]);

    return {
      paidAmount: paid[0]?.paidAmount ?? 0,
      paymentCount: paid[0]?.paymentCount ?? 0,
      failedAttemptCount: failed[0]?.failedAttemptCount ?? 0,
      refundedAmount: refunds[0]?.refundedAmount ?? 0,
      refundCount: refunds[0]?.refundCount ?? 0,
      refundInProgressAmount: refunds[0]?.refundInProgressAmount ?? 0,
      refundInProgressCount: refunds[0]?.refundInProgressCount ?? 0,
    };
  },

  /** The buyer's holds that are still open (the seat is kept, nothing charged), soonest first. */
  async listWaitingHolds(userId: string, now: Date): Promise<WaitingHold[]> {
    const rows = await db
      .select({
        paymentId: paymentsTable.id,
        title: itemTitle,
        eventSlug: eventsTable.slug,
        holdEndsAt: paymentsTable.expiresAt,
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
      .where(
        and(
          eq(paymentsTable.userId, userId),
          eq(paymentsTable.status, "pending"),
          gt(paymentsTable.expiresAt, now),
        ),
      )
      .orderBy(asc(paymentsTable.expiresAt));

    return rows;
  },

  /** One payment of this buyer with its item, organizer and buyer; null for anyone else's id. */
  async findPaymentWithItem(
    paymentId: string,
    userId: string,
  ): Promise<PaymentWithItem | null> {
    const [row] = await paymentWithItemQuery()
      .where(
        and(eq(paymentsTable.id, paymentId), eq(paymentsTable.userId, userId)),
      )
      .limit(1);
    return row ?? null;
  },

  /** One CONFIRMED refund of this buyer's payment, with that payment; null otherwise. */
  async findConfirmedRefund(
    refundId: string,
    userId: string,
  ): Promise<RefundWithPayment | null> {
    const [row] = await db
      .select({ refund: refundsTable, payment: paymentsTable })
      .from(refundsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
      .where(
        and(
          eq(refundsTable.id, refundId),
          eq(paymentsTable.userId, userId),
          eq(refundsTable.status, "succeeded"),
        ),
      )
      .limit(1);
    return row ?? null;
  },

  /** The refunds of a payment that are confirmed or still pending, oldest first. */
  async listRefundsOfPayment(paymentId: string): Promise<Refund[]> {
    return db
      .select()
      .from(refundsTable)
      .where(
        and(
          eq(refundsTable.paymentId, paymentId),
          inArray(refundsTable.status, ["succeeded", "pending"]),
        ),
      )
      .orderBy(asc(refundsTable.createdAt));
  },
};

export type PaymentHistoryRepository = typeof paymentHistoryRepository;
