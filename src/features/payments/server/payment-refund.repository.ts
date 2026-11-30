import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventRegistrationsTable,
  paymentsTable,
  refundsTable,
  sessionRegistrationsTable,
  sessionsTable,
  type NewRefund,
  type Payment,
  type PaymentStatus,
  type Refund,
} from "../../../db/schemas";
import type { DbTransaction } from "./payment-checkout.repository";

/** A refund that is still owed, with what is needed to send it to Stripe. */
export type PendingRefund = {
  refund: Refund;
  payment: Pick<
    Payment,
    | "id"
    | "stripePaymentIntentId"
    | "platformFeeAmount"
    | "itemAmount"
    | "totalAmount"
    | "refundedAmount"
    | "status"
  >;
};

/** A succeeded payment that can still be refunded: its id and the whole total. */
export type RefundablePayment = Pick<Payment, "id" | "totalAmount">;

const pendingColumns = {
  refund: refundsTable,
  payment: {
    id: paymentsTable.id,
    stripePaymentIntentId: paymentsTable.stripePaymentIntentId,
    platformFeeAmount: paymentsTable.platformFeeAmount,
    itemAmount: paymentsTable.itemAmount,
    totalAmount: paymentsTable.totalAmount,
    refundedAmount: paymentsTable.refundedAmount,
    status: paymentsTable.status,
  },
};

/**
 * The only code that touches the `refunds` table. A refund row is the to-do list of money that
 * must go back: it is inserted INSIDE the transaction of the cancel that owes it, so the cancel
 * and the debt commit together, and Stripe is called later (never inside a transaction).
 *
 * Every write that changes a refund's STATUS has the status it expects in its WHERE, so a late or
 * repeated call changes nothing instead of moving a refund backwards.
 */
export const paymentRefundRepository = {
  /** The service owns the transaction; the repository only runs inside it. */
  transaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(work);
  },

  /**
   * Owes these refunds. A payment that already has a live refund (pending or succeeded) is skipped
   * by the partial unique index, so a double click, or the user and the organizer cancelling at the
   * same moment, owes the money once. Returns only the rows that were really inserted.
   */
  async insertPending(
    tx: DbTransaction,
    rows: Pick<NewRefund, "paymentId" | "amount" | "reason">[],
  ): Promise<Refund[]> {
    if (rows.length === 0) return [];
    return tx
      .insert(refundsTable)
      .values(rows)
      .onConflictDoNothing()
      .returning();
  },

  /**
   * Whether the payment already owes or got a refund (pending or succeeded). The payment row's
   * `refundedAmount` only moves once Stripe confirms, so this is the truth for "is money already on
   * its way back?". Runs inside the caller's transaction, under the payment's lock.
   */
  async hasLiveRefund(tx: DbTransaction, paymentId: string): Promise<boolean> {
    const [row] = await tx
      .select({ id: refundsTable.id })
      .from(refundsTable)
      .where(
        and(
          eq(refundsTable.paymentId, paymentId),
          inArray(refundsTable.status, ["pending", "succeeded"]),
        ),
      )
      .limit(1);
    return Boolean(row);
  },

  /** Succeeded payments of an event: its tickets AND the seats of its sessions. */
  async findRefundableForEvent(
    tx: DbTransaction,
    eventId: string,
  ): Promise<RefundablePayment[]> {
    return tx
      .select({ id: paymentsTable.id, totalAmount: paymentsTable.totalAmount })
      .from(paymentsTable)
      .where(
        and(
          eq(paymentsTable.status, "succeeded"),
          or(
            inArray(
              paymentsTable.eventRegistrationId,
              tx
                .select({ id: eventRegistrationsTable.id })
                .from(eventRegistrationsTable)
                .where(eq(eventRegistrationsTable.eventId, eventId)),
            ),
            inArray(
              paymentsTable.sessionRegistrationId,
              tx
                .select({ id: sessionRegistrationsTable.id })
                .from(sessionRegistrationsTable)
                .innerJoin(
                  sessionsTable,
                  eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
                )
                .where(eq(sessionsTable.eventId, eventId)),
            ),
          ),
        ),
      );
  },

  /** Succeeded payments of the seats booked in one session. */
  async findRefundableForSession(
    tx: DbTransaction,
    sessionId: string,
  ): Promise<RefundablePayment[]> {
    return tx
      .select({ id: paymentsTable.id, totalAmount: paymentsTable.totalAmount })
      .from(paymentsTable)
      .where(
        and(
          eq(paymentsTable.status, "succeeded"),
          inArray(
            paymentsTable.sessionRegistrationId,
            tx
              .select({ id: sessionRegistrationsTable.id })
              .from(sessionRegistrationsTable)
              .where(eq(sessionRegistrationsTable.sessionId, sessionId)),
          ),
        ),
      );
  },

  /** The refunds still owed, oldest first, at most `limit`: the job's work list. */
  async listPending(limit: number): Promise<PendingRefund[]> {
    return db
      .select(pendingColumns)
      .from(refundsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
      .where(eq(refundsTable.status, "pending"))
      .orderBy(asc(refundsTable.createdAt))
      .limit(limit);
  },

  /** The refunds with these ids that are still owed (the cancel that made them sends them first). */
  async findPendingByIds(ids: string[]): Promise<PendingRefund[]> {
    if (ids.length === 0) return [];
    return db
      .select(pendingColumns)
      .from(refundsTable)
      .innerJoin(paymentsTable, eq(paymentsTable.id, refundsTable.paymentId))
      .where(
        and(inArray(refundsTable.id, ids), eq(refundsTable.status, "pending")),
      )
      .orderBy(asc(refundsTable.createdAt));
  },

  /**
   * Remembers the Stripe refund of a pending row. Writes only while no id is stored (or the same
   * one), so a retry is harmless and a second, different refund can never replace the first.
   */
  async attachStripeRefund(
    refundId: string,
    stripeRefundId: string,
  ): Promise<boolean> {
    const rows = await db
      .update(refundsTable)
      .set({ stripeRefundId })
      .where(
        and(
          eq(refundsTable.id, refundId),
          eq(refundsTable.status, "pending"),
          sql`(${refundsTable.stripeRefundId} IS NULL OR ${refundsTable.stripeRefundId} = ${stripeRefundId})`,
        ),
      )
      .returning({ id: refundsTable.id });
    return rows.length > 0;
  },

  /** One refund locked until the transaction ends, so a webhook and the job take turns. */
  async lockById(tx: DbTransaction, refundId: string): Promise<Refund | null> {
    const [row] = await tx
      .select()
      .from(refundsTable)
      .where(eq(refundsTable.id, refundId))
      .for("update")
      .limit(1);
    return row ?? null;
  },

  /** The pending refunds of one payment (at most one, by the unique index). */
  async listPendingForPayment(
    tx: DbTransaction,
    paymentId: string,
  ): Promise<Refund[]> {
    return tx
      .select()
      .from(refundsTable)
      .where(
        and(
          eq(refundsTable.paymentId, paymentId),
          eq(refundsTable.status, "pending"),
        ),
      );
  },

  /** pending -> succeeded, with the time the money went back. null = it was not pending. */
  async markSucceeded(
    tx: DbTransaction,
    refundId: string,
    at: Date,
  ): Promise<boolean> {
    const rows = await tx
      .update(refundsTable)
      .set({ status: "succeeded", refundedAt: at, failureReason: null })
      .where(
        and(eq(refundsTable.id, refundId), eq(refundsTable.status, "pending")),
      )
      .returning({ id: refundsTable.id });
    return rows.length > 0;
  },

  /** pending -> failed, with why, for the admin. null = it was not pending. */
  async markFailed(
    refundId: string,
    failureReason: string,
    tx?: DbTransaction,
  ): Promise<boolean> {
    const rows = await (tx ?? db)
      .update(refundsTable)
      .set({ status: "failed", failureReason })
      .where(
        and(eq(refundsTable.id, refundId), eq(refundsTable.status, "pending")),
      )
      .returning({ id: refundsTable.id });
    return rows.length > 0;
  },

  /** The same for a refund that Stripe's `refund.failed` names by its own id. */
  async markFailedByStripeId(
    tx: DbTransaction,
    stripeRefundId: string,
    failureReason: string,
  ): Promise<boolean> {
    const rows = await tx
      .update(refundsTable)
      .set({ status: "failed", failureReason })
      .where(
        and(
          eq(refundsTable.stripeRefundId, stripeRefundId),
          eq(refundsTable.status, "pending"),
        ),
      )
      .returning({ id: refundsTable.id });
    return rows.length > 0;
  },

  /** The payment of a PaymentIntent, locked until the transaction ends. Null = not ours. */
  async lockPaymentByIntent(
    tx: DbTransaction,
    paymentIntentId: string,
  ): Promise<Payment | null> {
    const [row] = await tx
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.stripePaymentIntentId, paymentIntentId))
      .for("update")
      .limit(1);
    return row ?? null;
  },

  /** One payment locked by its id (the job confirms a refund against it). */
  async lockPaymentById(
    tx: DbTransaction,
    paymentId: string,
  ): Promise<Payment | null> {
    const [row] = await tx
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.id, paymentId))
      .for("update")
      .limit(1);
    return row ?? null;
  },

  /**
   * Records how much of the payment has gone back, and the status that says so. Only a payment
   * that was paid can change, and only FORWARD: the total never goes down.
   */
  async setRefunded(
    tx: DbTransaction,
    paymentId: string,
    refundedAmount: number,
    status: Extract<PaymentStatus, "partially_refunded" | "refunded">,
  ): Promise<boolean> {
    const rows = await tx
      .update(paymentsTable)
      .set({ refundedAmount, status })
      .where(
        and(
          eq(paymentsTable.id, paymentId),
          inArray(paymentsTable.status, ["succeeded", "partially_refunded"]),
          sql`${paymentsTable.refundedAmount} < ${refundedAmount}`,
        ),
      )
      .returning({ id: paymentsTable.id });
    return rows.length > 0;
  },
};

export type PaymentRefundRepository = typeof paymentRefundRepository;
