import "server-only";
import { describeError } from "../../../core/http/safe-error";
import type { Payment } from "../../../db/schemas";
import {
  paymentCheckoutRepository,
  type PaymentCheckoutRepository,
} from "./payment-checkout.repository";
import {
  paymentSettlementService,
  type PaymentSettlementService,
} from "./payment-settlement.service";
import * as stripePaymentGateway from "./stripe-payment.gateway";

/**
 * A hold is swept only this long AFTER it ended. The seat is free at the exact moment the hold
 * ends (the seat count ignores it), so nothing waits for the sweep; the grace only keeps the
 * sweep from cancelling the payment of someone who is confirming their card in the last seconds.
 */
export const SWEEP_GRACE_MINUTES = 2;
/** The most holds one run releases. The rest wait for the next run: a run stays short. */
export const SWEEP_BATCH_SIZE = 50;

/** What one run did, for the cron route's answer and the logs. Only counts: nothing personal. */
export type SweepResult = {
  /** Holds that had ended and were looked at. */
  found: number;
  /** Released: the payment and the held registration are cancelled and the seat is free. */
  released: number;
  /**
   * Paid after all: Stripe said the intent SUCCEEDED but no webhook ever told us (lost or late),
   * so it was applied exactly as the webhook would have (the ticket, or a refund when there was no
   * seat left or it was a duplicate).
   */
  settled: number;
  /** Left alone on purpose: money is still being processed, or it changed since the list was read. */
  skipped: number;
  /** Could not be handled (Stripe or the database failed). The next run tries again. */
  failed: number;
};

export type PaymentHoldSweepDeps = {
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "findExpiredPendingHolds"
    | "transaction"
    | "lockById"
    | "markCancelled"
    | "cancelPendingRegistration"
    | "cancelPendingSessionRegistration"
  >;
  gateway: Pick<
    typeof stripePaymentGateway,
    "retrievePaymentIntent" | "cancelPaymentIntent"
  >;
  /** Applies a succeeded intent exactly as the webhook does. */
  settlement: Pick<PaymentSettlementService, "settleSucceeded">;
  now?: () => Date;
};

export function createPaymentHoldSweepService({
  checkoutRepository,
  gateway,
  settlement,
  now = () => new Date(),
}: PaymentHoldSweepDeps) {
  /**
   * Releases ONE ended hold. Order matters, and each step is a rule:
   *
   * 1. Ask Stripe first (outside any transaction).
   *    - SUCCEEDED: the buyer paid and no webhook told us (it was lost, or is very late). Apply it
   *      exactly as the webhook would (`settleSucceeded`: the ticket if the seat is free, else a
   *      refund). Releasing the hold here would cancel a payment that is already paid.
   *    - PROCESSING: money is still on its way and the webhook will decide: left alone.
   * 2. In one transaction, under the payment's lock, check AGAIN that it is still pending and
   *    still ended (a buyer may have extended it a moment ago), then cancel the payment and the
   *    held registration together.
   * 3. Only AFTER the commit cancel the intent on Stripe so it can never be paid later. If that
   *    call fails nothing is undone: the seat is already free and consistent, and an intent paid
   *    afterwards reaches the webhook as a late payment, which it handles.
   */
  async function releaseOne(
    payment: Payment,
    at: Date,
    cutoff: Date,
  ): Promise<"released" | "settled" | "skipped"> {
    const intentId = payment.stripePaymentIntentId;
    const intent = intentId
      ? await gateway.retrievePaymentIntent(intentId)
      : null;
    if (intent?.status === "succeeded") {
      // Only for the intent our row names, with our own id: the same safety as the buyer's sync.
      if (intent.metadata.paymentId !== payment.id) return "skipped";
      await settlement.settleSucceeded({
        intent,
        paymentId: payment.id,
        source: { kind: "sync" },
      });
      return "settled";
    }
    if (intent?.status === "processing") return "skipped";

    const released = await checkoutRepository.transaction(async (tx) => {
      const locked = await checkoutRepository.lockById(tx, payment.id);
      if (!locked || locked.status !== "pending" || locked.expiresAt > cutoff) {
        return false;
      }
      await checkoutRepository.markCancelled(tx, payment.id);
      if (locked.eventRegistrationId) {
        await checkoutRepository.cancelPendingRegistration(
          tx,
          locked.eventRegistrationId,
          at,
        );
      }
      if (locked.sessionRegistrationId) {
        await checkoutRepository.cancelPendingSessionRegistration(
          tx,
          locked.sessionRegistrationId,
          at,
        );
      }
      return true;
    });
    if (!released) return "skipped";

    if (intentId && intent && intent.status !== "canceled") {
      try {
        await gateway.cancelPaymentIntent(intentId, "abandoned");
      } catch (error) {
        console.error(
          "[payments] sweep: could not cancel the intent of a released hold:",
          describeError(error),
        );
      }
    }
    return "released";
  }

  return {
    /**
     * One sweep: releases the holds that ended more than the grace ago, oldest first, one at a time
     * (so Stripe and the database are not hit in parallel). One hold that fails never stops the
     * rest, and the whole thing is safe to run again: Vercel may deliver a cron call twice, and a
     * released hold is simply no longer in the list.
     */
    async sweepExpiredHolds(): Promise<SweepResult> {
      const at = now();
      const cutoff = new Date(at.getTime() - SWEEP_GRACE_MINUTES * 60 * 1000);
      const holds = await checkoutRepository.findExpiredPendingHolds(
        cutoff,
        SWEEP_BATCH_SIZE,
      );

      const result: SweepResult = {
        found: holds.length,
        released: 0,
        settled: 0,
        skipped: 0,
        failed: 0,
      };
      for (const hold of holds) {
        try {
          const outcome = await releaseOne(hold, at, cutoff);
          if (outcome === "released") result.released += 1;
          else if (outcome === "settled") result.settled += 1;
          else result.skipped += 1;
        } catch (error) {
          result.failed += 1;
          console.error(
            "[payments] sweep: a hold could not be released:",
            { paymentId: hold.id },
            describeError(error),
          );
        }
      }
      return result;
    },
  };
}

export type PaymentHoldSweepService = ReturnType<
  typeof createPaymentHoldSweepService
>;

export const paymentHoldSweepService = createPaymentHoldSweepService({
  checkoutRepository: paymentCheckoutRepository,
  gateway: stripePaymentGateway,
  settlement: paymentSettlementService,
});
