import "server-only";
import { z } from "zod";
import { env } from "../../../config/env";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ServiceUnavailableError,
  ValidationError,
} from "../../../core/http/errors";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import {
  eventSeatsRepository,
  type EventSeatsRepository,
} from "./event-seats.repository";
import {
  paymentCheckoutRepository,
  type PaymentCheckoutRepository,
} from "./payment-checkout.repository";
import { failureMessageFor } from "./payment-failure-message";
import {
  paymentRefundRepository,
  type PaymentRefundRepository,
} from "./payment-refund.repository";
import {
  paymentRefundService,
  type PaymentRefundService,
} from "./payment-refund.service";
import { createPaymentSettlementService } from "./payment-settlement.service";
import * as stripePaymentGateway from "./stripe-payment.gateway";
import type { VerifiedPaymentEvent } from "./stripe-payment.gateway";
import {
  stripeWebhookEventRepository,
  type StripeWebhookEventRepository,
} from "./stripe-webhook-event.repository";

/**
 * What happened to a delivery. Stripe only looks at "2xx or not": the route never shows this, but
 * the tests and the logs read it.
 * - `processed`: the event changed something (a ticket was issued, a failure was stored).
 * - `refunded`: money was given back (no seat, a duplicate payment, or an intent with no ticket).
 * - `duplicate`: this event id was already handled.
 * - `ignored`: nothing to do (an event type we do not use, or a payment that is not ours).
 */
export type PaymentWebhookOutcome =
  "processed" | "refunded" | "duplicate" | "ignored";

export type PaymentWebhookDeps = {
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "transaction"
    | "findForWebhook"
    | "lockEvent"
    | "lockById"
    | "findRegistrationStatus"
    | "markSucceeded"
    | "registerAfterPayment"
    | "cancelPendingRegistration"
    | "hasEarlierSucceededPayment"
    | "findSessionRegistrationStatus"
    | "findSessionIdOfRegistration"
    | "findSessionFacts"
    | "findUserEventRegistrationStatus"
    | "registerSessionAfterPayment"
    | "cancelPendingSessionRegistration"
    | "recordFailure"
  >;
  seats: Pick<
    EventSeatsRepository,
    "countSeatsTaken" | "countSessionSeatsTaken"
  >;
  webhookEventRepository: Pick<
    StripeWebhookEventRepository,
    "recordInTransaction" | "forget"
  >;
  /** Asked whether a refund is already owed, so a late delivery never refunds twice. */
  refundRepository: Pick<PaymentRefundRepository, "hasLiveRefund">;
  gateway: Pick<
    typeof stripePaymentGateway,
    "verifyPaymentEvent" | "refundFullPayment"
  >;
  /** The money going back: `charge.refunded` and `refund.failed` are handled there. */
  refunds: Pick<
    PaymentRefundService,
    | "applyChargeRefunded"
    | "applyRefundFailed"
    | "queueFullRefund"
    | "sendRefunds"
  >;
  /** Tells the buyer their paid ticket is confirmed (the settlement writes it with the ticket). */
  notifications: Pick<NotificationService, "notify" | "dispatch">;
  /** Signing secret of the Stripe event destination for the payment events. */
  secret: string | undefined;
  now?: () => Date;
};

const uuid = z.uuid();

export function createPaymentWebhookService({
  checkoutRepository,
  seats,
  webhookEventRepository,
  refundRepository,
  gateway,
  refunds,
  notifications,
  secret,
  now = () => new Date(),
}: PaymentWebhookDeps) {
  // The decide-and-write of a succeeded intent is shared with the "ask Stripe" sync.
  const settlement = createPaymentSettlementService({
    checkoutRepository,
    seats,
    refundRepository,
    refunds,
    webhookEventRepository,
    gateway,
    notifications,
    now,
  });

  /**
   * Our payment id, from the metadata we wrote when the intent was made. Only a lookup key: the
   * row is read again under a lock and the intent id and amounts are checked against it. A
   * missing or malformed id means the intent is not ours (for example `stripe trigger`).
   */
  function paymentIdOf(event: VerifiedPaymentEvent): string | null {
    const id = event.paymentIntent?.metadata.paymentId ?? null;
    return id && uuid.safeParse(id).success ? id : null;
  }

  /**
   * `payment_intent.succeeded`. Everything that matters (locks, the decision, the ticket or the
   * refund, the event id in the same transaction) is `settleSucceeded`, shared with the sync.
   */
  async function handleSucceeded(
    event: VerifiedPaymentEvent,
  ): Promise<PaymentWebhookOutcome> {
    const intent = event.paymentIntent;
    const paymentId = paymentIdOf(event);
    if (!intent || !paymentId) return "ignored";

    return settlement.settleSucceeded({
      intent,
      paymentId,
      source: { kind: "webhook", eventId: event.id, eventType: event.type },
    });
  }

  /**
   * `payment_intent.payment_failed`: a declined card. Stores a safe sentence for the buyer and
   * nothing else: the payment stays pending, so they retry on the SAME intent until the hold ends.
   * A failure that arrives after the payment succeeded (out of order) changes nothing.
   */
  async function handleFailed(
    event: VerifiedPaymentEvent,
  ): Promise<PaymentWebhookOutcome> {
    const intent = event.paymentIntent;
    const paymentId = paymentIdOf(event);
    if (!intent || !paymentId) return "ignored";
    // Set inside the transaction by the delivery that stored the failure; queued after the commit.
    let notification: NotifyResult | undefined;

    const outcome = await checkoutRepository.transaction(
      async (tx): Promise<PaymentWebhookOutcome> => {
        if (
          !(await webhookEventRepository.recordInTransaction(
            tx,
            event.id,
            event.type,
          ))
        ) {
          return "duplicate";
        }
        const payment = await checkoutRepository.lockById(tx, paymentId);
        if (
          !payment ||
          payment.status !== "pending" ||
          payment.stripePaymentIntentId !== intent.id
        ) {
          return "ignored";
        }
        const reason = failureMessageFor(intent.lastError);
        await checkoutRepository.recordFailure(tx, paymentId, reason);
        // Tell the buyer, in the same transaction as the stored failure. Only a delivery that
        // changed something gets here: a repeated delivery (the event id was seen) or a failure
        // of a payment that is no longer pending stops above. Each failed ATTEMPT is a separate
        // Stripe event, so each one is told. `reason` is the safe sentence the checkout page
        // shows too, never Stripe's raw message.
        notification = await notifications.notify(
          {
            userId: payment.userId,
            type: "payment_failed",
            title: "Your payment didn't go through.",
            body: reason,
            paymentId: payment.id,
          },
          tx,
        );
        return "processed";
      },
    );
    // The transaction committed: only now may the notification's jobs be queued. Never throws.
    if (notification) await notifications.dispatch([notification]);
    return outcome;
  }

  return {
    /**
     * Handles one delivery. Throws a 400 when the signature is wrong (nothing is touched) and
     * lets a Stripe or database failure bubble up as 5xx ON PURPOSE: a non-2xx answer is how
     * Stripe knows to send the event again (for up to three days).
     *
     * Every verified delivery leaves one log line (type, event id, what happened; nothing
     * personal), so a webhook that arrives and is ignored shows in the server's own terminal
     * instead of being invisible.
     */
    async handle(
      rawBody: string,
      signature: string,
    ): Promise<PaymentWebhookOutcome> {
      if (!secret) {
        throw new ServiceUnavailableError(
          "WEBHOOK_NOT_CONFIGURED",
          "The webhook is not configured",
        );
      }

      let event: VerifiedPaymentEvent;
      try {
        event = gateway.verifyPaymentEvent(rawBody, signature, secret);
      } catch {
        // Wrong secret, edited body or a replay that is too old. Never say which.
        console.warn("[payments] webhook: a delivery failed verification");
        throw new ValidationError("Invalid webhook signature");
      }

      let outcome: PaymentWebhookOutcome;
      switch (event.type) {
        case "payment_intent.succeeded":
          outcome = await handleSucceeded(event);
          break;
        case "payment_intent.payment_failed":
          outcome = await handleFailed(event);
          break;
        case "charge.refunded":
          outcome = event.charge
            ? await refunds.applyChargeRefunded(event.charge, {
                eventId: event.id,
                eventType: event.type,
              })
            : "ignored";
          break;
        case "refund.failed":
          outcome = event.refund
            ? await refunds.applyRefundFailed(event.refund, {
                eventId: event.id,
                eventType: event.type,
              })
            : "ignored";
          break;
        default:
          // Including payment_intent.canceled: our own cancel already ended the payment.
          outcome = "ignored";
      }
      console.info("[payments] webhook delivery", {
        type: event.type,
        eventId: event.id,
        outcome,
      });
      return outcome;
    },
  };
}

export type PaymentWebhookService = ReturnType<
  typeof createPaymentWebhookService
>;

export const paymentWebhookService = createPaymentWebhookService({
  checkoutRepository: paymentCheckoutRepository,
  seats: eventSeatsRepository,
  webhookEventRepository: stripeWebhookEventRepository,
  refundRepository: paymentRefundRepository,
  gateway: stripePaymentGateway,
  refunds: paymentRefundService,
  notifications: notificationService,
  secret: env.STRIPE_PAYMENT_WEBHOOK_SECRET,
});
