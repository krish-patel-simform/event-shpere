import "server-only";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { describeError } from "../../../core/http/safe-error";
import type { Payment, Refund, RefundReason } from "../../../db/schemas";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import { formatMoney } from "../utils/platform-fee-money";
import {
  paymentRefundRepository,
  type PaymentRefundRepository,
  type PendingRefund,
  type RefundablePayment,
} from "./payment-refund.repository";
import type { DbTransaction } from "./payment-checkout.repository";
import * as stripePaymentGateway from "./stripe-payment.gateway";
import { RefundRejectedError } from "./stripe-payment.gateway";
import type {
  ChargeRefundView,
  FailedRefundView,
} from "./stripe-payment.gateway";
import {
  stripeWebhookEventRepository,
  type StripeWebhookEventRepository,
} from "./stripe-webhook-event.repository";

/** The most refunds one run sends. The rest wait for the next run: a run stays short. */
export const REFUND_BATCH_SIZE = 25;
/** The few refunds sent inside the request that cancelled an event or session; the job sends the rest. */
export const INLINE_REFUND_BATCH = 10;

/** What one run did, for the cron route's answer and the logs. Only counts: nothing personal. */
export type RefundRunResult = {
  /** Refunds that were owed and looked at. */
  found: number;
  /** Sent to Stripe now (the money is confirmed later, by the webhook or the next run). */
  requested: number;
  /** Stripe says the money went back: the refund and the payment are updated. */
  confirmed: number;
  /** Stripe refused it for good: marked failed for an admin. */
  failed: number;
  /** Already with Stripe and still on its way: nothing to do yet. */
  waiting: number;
  /** Could not be handled now (Stripe or the database failed). The next run tries again. */
  errors: number;
};

/** What a handled refund webhook delivery did. Stripe only looks at "2xx or not". */
export type RefundWebhookOutcome = "processed" | "duplicate" | "ignored";

type DeliveryFacts = { eventId: string; eventType: string };

export type PaymentRefundDeps = {
  refundRepository: Pick<
    PaymentRefundRepository,
    | "transaction"
    | "insertPending"
    | "findRefundableForEvent"
    | "findRefundableForSession"
    | "listPending"
    | "findPendingByIds"
    | "attachStripeRefund"
    | "lockById"
    | "listPendingForPayment"
    | "markSucceeded"
    | "markFailed"
    | "markFailedByStripeId"
    | "lockPaymentByIntent"
    | "lockPaymentById"
    | "setRefunded"
  >;
  gateway: Pick<
    typeof stripePaymentGateway,
    "refundFullPayment" | "refundTicketOnly" | "retrieveRefund"
  >;
  webhookEventRepository: Pick<
    StripeWebhookEventRepository,
    "recordInTransaction"
  >;
  /**
   * The buyer's notifications (the notifications feature): the moment a refund becomes
   * `succeeded` the buyer is told, written in the SAME transaction as the status change.
   */
  notifications: Pick<NotificationService, "notify" | "dispatch">;
  now?: () => Date;
};

/**
 * The money going back. Two halves:
 *
 * 1. OWING it. A cancel inserts one `pending` refund per paid payment in ITS OWN transaction
 *    (`queue...`), so the cancel and the debt commit together and a cancel can never lose its
 *    refund. A user's cancel owes the PRICE only (the platform fee stays); an organizer's owes
 *    the WHOLE total. Which one is the refund's `reason`, never guessed from state later.
 * 2. PAYING it. After the commit, `sendRefunds` (the cancelling request) and `processPending` (the
 *    job) call Stripe, one refund at a time, with the refund row's own id as the idempotency key,
 *    so a row is never refunded twice however often this runs. Nothing is marked refunded by
 *    Stripe's answer to the create call: the verified `charge.refunded` webhook (or our own read
 *    of the refund in the next run) confirms it, and only then do the refund and the payment
 *    change.
 */
export function createPaymentRefundService({
  refundRepository,
  gateway,
  webhookEventRepository,
  notifications,
  now = () => new Date(),
}: PaymentRefundDeps) {
  /**
   * Tells the buyer one refund went back. Called inside the transaction, ONLY when `markSucceeded`
   * really changed the row (pending -> succeeded), which is true once per refund however often
   * Stripe delivers `charge.refunded` or the job asks. The notification links the payment and the
   * refund, so "View receipt" opens that refund's receipt.
   */
  function refundedNotice(
    tx: DbTransaction,
    payment: Payment,
    refund: Refund,
  ): Promise<NotifyResult> {
    return notifications.notify(
      {
        userId: payment.userId,
        type: "refund_processed",
        title: "Your refund was processed.",
        body: `${formatMoney(refund.amount)} is on its way back to your original payment method.`,
        paymentId: payment.id,
        refundId: refund.id,
      },
      tx,
    );
  }

  /** Looks the refund up at Stripe and applies what it says, or sends it when it was never sent. */
  async function sendOne(
    item: PendingRefund,
  ): Promise<"requested" | "confirmed" | "failed" | "waiting"> {
    const { refund, payment } = item;

    // Already sent: only ask Stripe how it stands.
    if (refund.stripeRefundId) {
      const state = await gateway.retrieveRefund(refund.stripeRefundId);
      if (!state) {
        await refundRepository.markFailed(refund.id, "stripe_refund_missing");
        return "failed";
      }
      if (state.status === "succeeded") {
        await confirm(refund.id, payment.id, state.amount);
        return "confirmed";
      }
      if (state.status === "failed" || state.status === "canceled") {
        await refundRepository.markFailed(
          refund.id,
          state.failureReason ?? state.status,
        );
        return "failed";
      }
      return "waiting";
    }

    const paymentIntentId = payment.stripePaymentIntentId;
    if (!paymentIntentId) {
      // A refund can only be owed for a payment that was paid, which always has an intent.
      await refundRepository.markFailed(refund.id, "no_payment_intent");
      return "failed";
    }

    try {
      // The refund row's id is the key: same row = same Stripe refund, however often this runs.
      const idempotencyKey = `refund:${refund.id}`;
      // Only the buyer's own cancel keeps the platform fee. Every other reason gives it ALL back.
      const created =
        refund.reason === "user_cancelled"
          ? await gateway.refundTicketOnly({
              paymentIntentId,
              paymentId: payment.id,
              amount: refund.amount,
              idempotencyKey,
            })
          : await gateway.refundFullPayment({
              paymentIntentId,
              paymentId: payment.id,
              hasPlatformFee: payment.platformFeeAmount > 0,
              idempotencyKey,
            });
      await refundRepository.attachStripeRefund(refund.id, created.id);
      return "requested";
    } catch (error) {
      if (error instanceof RefundRejectedError) {
        // Stripe will never accept this one (already refunded, the organizer's balance cannot
        // cover the reversal, ...): an admin has to look at it.
        await refundRepository.markFailed(refund.id, error.code);
        console.error("[payments] refund refused by Stripe", {
          refundId: refund.id,
          code: error.code,
        });
        return "failed";
      }
      throw error;
    }
  }

  /**
   * The money of one refund went back (Stripe said so). Under the payment's lock and the refund's:
   * the refund becomes succeeded and the payment's running total grows, with the status that says
   * so (`refunded` only when ALL of it is back). A refund the webhook already confirmed is left
   * alone, so the webhook and the job can never count it twice.
   */
  async function confirm(
    refundId: string,
    paymentId: string,
    refundedByStripe: number,
  ): Promise<void> {
    const notice = await refundRepository.transaction(
      async (tx): Promise<NotifyResult | undefined> => {
        const payment = await refundRepository.lockPaymentById(tx, paymentId);
        const refund = await refundRepository.lockById(tx, refundId);
        if (!payment || !refund || refund.status !== "pending") return;

        const total = Math.min(
          payment.refundedAmount + refundedByStripe,
          payment.totalAmount,
        );
        await refundRepository.setRefunded(
          tx,
          payment.id,
          total,
          total >= payment.totalAmount ? "refunded" : "partially_refunded",
        );
        const changed = await refundRepository.markSucceeded(
          tx,
          refund.id,
          now(),
        );
        return changed ? refundedNotice(tx, payment, refund) : undefined;
      },
    );
    // The transaction committed: only now may the notification's jobs be queued. Never throws.
    if (notice) await notifications.dispatch([notice]);
  }

  /** Runs `sendOne` over a list; one refund that fails never stops the rest. */
  async function run(items: PendingRefund[]): Promise<RefundRunResult> {
    const result: RefundRunResult = {
      found: items.length,
      requested: 0,
      confirmed: 0,
      failed: 0,
      waiting: 0,
      errors: 0,
    };
    for (const item of items) {
      try {
        const outcome = await sendOne(item);
        if (outcome === "requested") result.requested += 1;
        else if (outcome === "confirmed") result.confirmed += 1;
        else if (outcome === "failed") result.failed += 1;
        else result.waiting += 1;
      } catch (error) {
        result.errors += 1;
        console.error(
          "[payments] refund could not be handled now:",
          { refundId: item.refund.id },
          describeError(error),
        );
      }
    }
    return result;
  }

  return {
    /**
     * The USER cancelled their ticket or seat: owes the PRICE of each paid payment (the platform
     * fee stays). Run inside the cancel's transaction. Only a payment that is `succeeded` can be
     * refunded; any other is skipped. Returns the rows really inserted: a payment that already
     * has a live refund inserts nothing.
     */
    async queueUserCancel(
      tx: DbTransaction,
      payments: Pick<Payment, "id" | "itemAmount" | "status">[],
    ): Promise<Refund[]> {
      return refundRepository.insertPending(
        tx,
        payments
          .filter((payment) => payment.status === "succeeded")
          .map((payment) => ({
            paymentId: payment.id,
            amount: payment.itemAmount,
            reason: "user_cancelled" as const satisfies RefundReason,
          })),
      );
    },

    /**
     * The ORGANIZER cancelled an event: owes the WHOLE total (price and fee) of every paid ticket
     * and every paid session seat of it. Run inside the cancel's transaction, after the event row
     * was updated (that update also makes a payment that is confirming at this moment wait, then
     * find the event cancelled and give its money back itself).
     */
    async queueOrganizerCancelForEvent(
      tx: DbTransaction,
      eventId: string,
    ): Promise<number> {
      const owed = await refundRepository.findRefundableForEvent(tx, eventId);
      return queueFull(tx, owed);
    },

    /** The ORGANIZER cancelled one session: owes the whole total of each paid seat in it. */
    async queueOrganizerCancelForSession(
      tx: DbTransaction,
      sessionId: string,
    ): Promise<number> {
      const owed = await refundRepository.findRefundableForSession(
        tx,
        sessionId,
      );
      return queueFull(tx, owed);
    },

    /**
     * A payment arrived that cannot be honoured (the seat is gone, the event closed, or it
     * duplicates a ticket that is already held): owes the WHOLE total, price and fee. Run inside
     * the settlement's transaction, so the payment and the debt commit together: if Stripe is down
     * afterwards the row stays `pending` and the job sends it, with nothing left to remember.
     * Returns the rows really inserted: a payment that already has a live refund inserts nothing.
     */
    async queueFullRefund(
      tx: DbTransaction,
      payment: Pick<Payment, "id" | "totalAmount">,
      reason: Extract<RefundReason, "seat_unavailable" | "duplicate_payment">,
    ): Promise<Refund[]> {
      return refundRepository.insertPending(tx, [
        { paymentId: payment.id, amount: payment.totalAmount, reason },
      ]);
    },

    /**
     * Sends these refunds now (the request that just committed them). Best effort: a failure here
     * only means the job sends them later. Never throws.
     */
    async sendRefunds(refundIds: string[]): Promise<RefundRunResult> {
      try {
        return await run(await refundRepository.findPendingByIds(refundIds));
      } catch (error) {
        console.error(
          "[payments] refunds could not be sent now:",
          describeError(error),
        );
        return {
          found: refundIds.length,
          requested: 0,
          confirmed: 0,
          failed: 0,
          waiting: 0,
          errors: refundIds.length,
        };
      }
    },

    /**
     * The job: every refund still owed, oldest first, a batch at a time. It also asks Stripe about
     * the ones already sent, which confirms a refund whose webhook was lost. Safe to run twice:
     * the idempotency key is the refund row's id, and a confirmed refund is no longer pending.
     */
    async processPending(
      limit: number = REFUND_BATCH_SIZE,
    ): Promise<RefundRunResult> {
      return run(await refundRepository.listPending(limit));
    },

    /**
     * Sends the first few owed refunds right now, after a cancel that owes many (an organizer
     * cancelling an event): the request must not wait for hundreds of Stripe calls, so only
     * `INLINE_REFUND_BATCH` go now and the job sends the rest. Best effort: it never throws, so a
     * Stripe or database problem cannot fail a cancel that already committed.
     */
    async sendSomeNow(
      limit: number = INLINE_REFUND_BATCH,
    ): Promise<RefundRunResult | null> {
      try {
        return await run(await refundRepository.listPending(limit));
      } catch (error) {
        console.error(
          "[payments] refunds could not be sent now:",
          describeError(error),
        );
        return null;
      }
    },

    /**
     * `charge.refunded`: Stripe says money went back on a charge, with the TOTAL refunded so far.
     * In one transaction with the event id (a repeated delivery does nothing): the payment's
     * running total and status are brought up to that figure, never down, and the pending refund
     * of the payment is confirmed. A refund made without a row (the money of a stray intent,
     * refunded by the settlement) only updates the payment. An intent that is not ours is
     * ignored.
     */
    async applyChargeRefunded(
      charge: ChargeRefundView,
      delivery: DeliveryFacts,
    ): Promise<RefundWebhookOutcome> {
      if (!charge.paymentIntentId) return "ignored";
      const paymentIntentId = charge.paymentIntentId;
      // One per refund this delivery confirmed; queued after the commit.
      const notices: NotifyResult[] = [];

      const outcome = await refundRepository.transaction(
        async (tx): Promise<RefundWebhookOutcome> => {
          if (
            !(await webhookEventRepository.recordInTransaction(
              tx,
              delivery.eventId,
              delivery.eventType,
            ))
          ) {
            return "duplicate";
          }
          const payment = await refundRepository.lockPaymentByIntent(
            tx,
            paymentIntentId,
          );
          if (!payment) return "ignored";

          const total = Math.min(charge.amountRefunded, payment.totalAmount);
          if (total > 0) {
            await refundRepository.setRefunded(
              tx,
              payment.id,
              total,
              total >= payment.totalAmount ? "refunded" : "partially_refunded",
            );
          }
          // The refund we made for the cancel: it is done once the payment shows that much back.
          for (const refund of await refundRepository.listPendingForPayment(
            tx,
            payment.id,
          )) {
            if (
              total >= refund.amount &&
              (await refundRepository.markSucceeded(tx, refund.id, now()))
            ) {
              notices.push(await refundedNotice(tx, payment, refund));
            }
          }
          return "processed";
        },
      );
      // The transaction committed: only now may the notifications' jobs be queued. Never throws.
      await notifications.dispatch(notices);
      return outcome;
    },

    /**
     * `refund.failed`: Stripe could not return the money. Our refund row is marked failed, with
     * Stripe's reason, for an admin. The payment is not touched: nothing went back.
     */
    async applyRefundFailed(
      refund: FailedRefundView,
      delivery: DeliveryFacts,
    ): Promise<RefundWebhookOutcome> {
      return refundRepository.transaction(
        async (tx): Promise<RefundWebhookOutcome> => {
          if (
            !(await webhookEventRepository.recordInTransaction(
              tx,
              delivery.eventId,
              delivery.eventType,
            ))
          ) {
            return "duplicate";
          }
          const changed = await refundRepository.markFailedByStripeId(
            tx,
            refund.id,
            refund.failureReason ?? "failed",
          );
          return changed ? "processed" : "ignored";
        },
      );
    },
  };

  /** Owes the whole total of each of these payments, for an organizer's cancel. */
  async function queueFull(
    tx: DbTransaction,
    owed: RefundablePayment[],
  ): Promise<number> {
    const rows = await refundRepository.insertPending(
      tx,
      owed.map((payment) => ({
        paymentId: payment.id,
        amount: payment.totalAmount,
        reason: "organizer_cancelled" as const satisfies RefundReason,
      })),
    );
    return rows.length;
  }
}

export type PaymentRefundService = ReturnType<
  typeof createPaymentRefundService
>;

export const paymentRefundService = createPaymentRefundService({
  refundRepository: paymentRefundRepository,
  gateway: stripePaymentGateway,
  webhookEventRepository: stripeWebhookEventRepository,
  notifications: notificationService,
});
