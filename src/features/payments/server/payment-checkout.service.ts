import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import type {
  PaymentIntentDto,
  PaymentStatusDto,
} from "../schemas/payment-checkout.schemas";
import {
  paymentCheckoutRepository,
  type PaymentCheckoutRepository,
  type PaymentDetails,
} from "./payment-checkout.repository";
import {
  paymentSettlementService,
  type PaymentSettlementService,
} from "./payment-settlement.service";
import {
  payoutAccountRepository,
  type PayoutAccountRepository,
} from "./payout-account.repository";
import * as stripePaymentGateway from "./stripe-payment.gateway";
import type { PaymentIntentView } from "./stripe-payment.gateway";
import {
  stripeCustomerService,
  type StripeCustomerService,
} from "./stripe-customer.service";

type Actor = Pick<CurrentUser, "id">;

export type PaymentCheckoutServiceDeps = {
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "transaction"
    | "findOwnedDetails"
    | "lockById"
    | "attachPaymentIntent"
    | "swapPaymentIntent"
    | "markCancelled"
    | "cancelPendingRegistration"
    | "cancelPendingSessionRegistration"
  >;
  payoutAccountRepository: Pick<PayoutAccountRepository, "findByOrganizerId">;
  customers: Pick<StripeCustomerService, "getOrCreateStripeCustomer">;
  gateway: Pick<
    typeof stripePaymentGateway,
    "createPaymentIntent" | "retrievePaymentIntent" | "cancelPaymentIntent"
  >;
  /** Applies a succeeded intent exactly as the webhook does (the "ask Stripe" sync uses it). */
  settlement: Pick<PaymentSettlementService, "settleSucceeded">;
  now?: () => Date;
};

/** The one thing a hold that ended means for the buyer, whatever ended it. */
const holdEnded = () =>
  new ConflictError(
    "HOLD_EXPIRED",
    "Your seat is no longer held. Start again from the event page",
  );

const alreadyPaid = () =>
  new ConflictError(
    "PAYMENT_ALREADY_PAID",
    "This payment has already gone through",
  );

/** What the checkout and return pages read: our own row, in words and numbers for the buyer. */
function toStatusDto(details: PaymentDetails, at: Date): PaymentStatusDto {
  const { payment, event } = details;
  return {
    id: payment.id,
    status: payment.status,
    expired: payment.status === "pending" && payment.expiresAt <= at,
    expiresAt: payment.expiresAt.toISOString(),
    itemAmount: payment.itemAmount,
    platformFeeAmount: payment.platformFeeAmount,
    totalAmount: payment.totalAmount,
    currency: payment.currency,
    failureMessage: payment.failureReason,
    refundedAmount: payment.refundedAmount,
    registrationStatus: details.registrationStatus,
    kind: payment.kind,
    event: { id: event.id, slug: event.slug, title: event.title },
    session: details.session
      ? { id: details.session.id, title: details.session.title }
      : null,
  };
}

export function createPaymentCheckoutService({
  checkoutRepository,
  payoutAccountRepository,
  customers,
  gateway,
  settlement,
  now = () => new Date(),
}: PaymentCheckoutServiceDeps) {
  /** A Stripe failure is logged without data and the caller only sees a generic 503. */
  async function withStripe<T>(
    action: string,
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call();
    } catch (error) {
      console.error(
        `[payments] Stripe ${action} failed:`,
        describeError(error),
      );
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
  }

  /** The buyer's own payment. Someone else's id and an unknown id are the same 404. */
  async function requireOwned(
    actor: Actor,
    paymentId: string,
  ): Promise<PaymentDetails> {
    const details = await checkoutRepository.findOwnedDetails(
      paymentId,
      actor.id,
    );
    if (!details) throw new NotFoundError("Payment not found");
    return details;
  }

  /** The intent as the buyer's browser needs it. A missing secret is a Stripe fault, not ours. */
  function toIntentDto(
    details: PaymentDetails,
    intent: PaymentIntentView,
  ): PaymentIntentDto {
    const { payment } = details;
    if (!intent.clientSecret) {
      console.error("[payments] Stripe returned an intent without a secret");
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
    return {
      paymentId: payment.id,
      clientSecret: intent.clientSecret,
      expiresAt: payment.expiresAt.toISOString(),
      itemAmount: payment.itemAmount,
      platformFeeAmount: payment.platformFeeAmount,
      totalAmount: payment.totalAmount,
      currency: payment.currency,
    };
  }

  return {
    /** The buyer's own payment, read from OUR database. The pages poll this after paying. */
    async getMyPayment(
      actor: Actor,
      paymentId: string,
    ): Promise<PaymentStatusDto> {
      return toStatusDto(await requireOwned(actor, paymentId), now());
    },

    /**
     * "Ask Stripe": for a buyer whose webhook is late or lost. If the payment is still undecided
     * here, read its PaymentIntent from Stripe, and if Stripe says it SUCCEEDED, apply it exactly as
     * the webhook would (`settleSucceeded`: the ticket, or a refund when there is no seat or it is
     * a duplicate). Then answer the payment as it stands now. It never trusts the browser: only
     * Stripe saying `succeeded` for the intent stored on OUR row, with the amounts and fee we asked
     * for, changes anything; every other state of the intent changes nothing.
     *
     * Safe to repeat and to race with the webhook: every rule checks the current state under the
     * same locks, so the second one finds the work done. A payment that is already decided is
     * answered from our own database, with no call to Stripe.
     */
    async syncMyPayment(
      actor: Actor,
      paymentId: string,
    ): Promise<PaymentStatusDto> {
      const details = await requireOwned(actor, paymentId);
      const { payment } = details;
      const intentId = payment.stripePaymentIntentId;

      // Decided already, or no intent was ever made: nothing to ask Stripe.
      if (
        !intentId ||
        payment.status === "succeeded" ||
        payment.status === "partially_refunded" ||
        payment.status === "refunded"
      ) {
        return toStatusDto(details, now());
      }

      const intent = await withStripe("payment intent retrieve", () =>
        gateway.retrievePaymentIntent(intentId),
      );
      // Not paid (still waiting for a card, or the bank is still checking, or cancelled): nothing
      // to apply. A missing intent (null) is the same.
      if (intent?.status !== "succeeded") return toStatusDto(details, now());
      // The intent must be the one our row names for THIS payment.
      if (intent.metadata.paymentId !== payment.id) {
        console.error("[payments] sync: the intent is not this payment's");
        return toStatusDto(details, now());
      }

      try {
        await settlement.settleSucceeded({
          intent,
          paymentId: payment.id,
          source: { kind: "sync" },
        });
      } catch (error) {
        // The database or a refund failed: nothing half-done is left (one transaction, and a
        // refund repeats under the same key), so the buyer is told to try again.
        console.error(
          "[payments] sync: could not apply the payment:",
          describeError(error),
        );
        throw new ServiceUnavailableError(
          "PAYMENT_SYNC_FAILED",
          "We could not check your payment right now. Please try again.",
        );
      }
      return toStatusDto(await requireOwned(actor, paymentId), now());
    },

    /**
     * Makes (or hands back) the PaymentIntent for this payment and answers the `clientSecret`
     * the browser needs for Stripe's card form. Refused with 409 when it is already paid or
     * being processed, the hold ended, the event was cancelled or is over, or the organizer can
     * no longer be paid.
     *
     * Stripe is called OUTSIDE any database transaction. A payment that already has an intent
     * reuses it (a page refresh never makes a second one); the amount, the fee and the
     * organizer's account come from our own row and the organizer's open account, never from the
     * request. The secret is only passed on: it is not stored and not logged.
     */
    async createOrReuseIntent(
      actor: Actor,
      paymentId: string,
    ): Promise<PaymentIntentDto> {
      const details = await requireOwned(actor, paymentId);
      const { payment, event } = details;
      const at = now();

      if (
        payment.status === "succeeded" ||
        payment.status === "partially_refunded" ||
        payment.status === "refunded"
      ) {
        throw alreadyPaid();
      }
      if (
        payment.status !== "pending" ||
        payment.expiresAt <= at ||
        details.registrationStatus !== "pending_payment"
      ) {
        throw holdEnded();
      }
      if (event.status === "cancelled") {
        throw new ConflictError("EVENT_CANCELLED", "This event was cancelled");
      }
      if (event.endAt <= at) {
        throw new ConflictError("EVENT_ENDED", "This event is over");
      }
      // A session seat is also refused once its session was cancelled or has started (booking
      // stops there). Money that still arrives is refunded by the webhook.
      if (details.session) {
        if (details.session.status !== "scheduled") {
          throw new ConflictError(
            "SESSION_CANCELLED",
            "This session was cancelled",
          );
        }
        if (details.session.startAt && details.session.startAt <= at) {
          throw new ConflictError(
            "SESSION_STARTED",
            "Booking is closed: this session has already started",
          );
        }
      }

      // The organizer's OPEN account right now: it may have changed since the hold started.
      const account = await payoutAccountRepository.findByOrganizerId(
        payment.organizerId,
      );
      if (!account || !account.transfersEnabled || account.disconnectedAt) {
        throw new ConflictError(
          "ORGANIZER_PAYOUT_UNAVAILABLE",
          "This organizer cannot take payments right now",
        );
      }

      // Reuse the intent this payment already has, if Stripe still has it and it can be paid.
      let staleIntentId: string | null = null;
      if (payment.stripePaymentIntentId) {
        const existingId = payment.stripePaymentIntentId;
        const existing = await withStripe("payment intent retrieve", () =>
          gateway.retrievePaymentIntent(existingId),
        );
        if (existing) {
          if (existing.status === "succeeded") throw alreadyPaid();
          if (existing.status === "processing") {
            throw new ConflictError(
              "PAYMENT_PROCESSING",
              "Your payment is being processed. This page will update when it is done",
            );
          }
          if (existing.status === "canceled") throw holdEnded();
          if (existing.destinationAccountId === account.stripeAccountId) {
            return toIntentDto(details, existing);
          }
          // The organizer's account changed after the intent was made: it would pay the old one.
          staleIntentId = existing.id;
        }
      }

      const customerId = await customers.getOrCreateStripeCustomer(actor.id);

      // The key holds the account, so a NEW account gets a NEW intent while a double click on the
      // same account gets the same one. The parameters for one key never change.
      const created = await withStripe("payment intent create", () =>
        gateway.createPaymentIntent({
          paymentId: payment.id,
          userId: actor.id,
          eventId: event.id,
          sessionId: details.session?.id,
          amount: payment.totalAmount,
          currency: payment.currency,
          customerId,
          platformFeeAmount: payment.platformFeeAmount,
          destinationAccountId: account.stripeAccountId,
          idempotencyKey: `payment:${payment.id}:${account.stripeAccountId}`,
        }),
      );

      const saved = staleIntentId
        ? await checkoutRepository.swapPaymentIntent(
            payment.id,
            staleIntentId,
            created.id,
          )
        : await checkoutRepository.attachPaymentIntent(payment.id, created.id);

      if (!saved) {
        // Another request stored an intent first. Use what is stored, and drop ours if it differs.
        const fresh = await requireOwned(actor, paymentId);
        const storedId = fresh.payment.stripePaymentIntentId;
        if (!storedId || storedId === created.id) throw holdEnded();
        await withStripe("payment intent cancel", () =>
          gateway.cancelPaymentIntent(created.id, "duplicate"),
        );
        const stored = await withStripe("payment intent retrieve", () =>
          gateway.retrievePaymentIntent(storedId),
        );
        if (!stored) throw holdEnded();
        return toIntentDto(fresh, stored);
      }

      // The old intent can no longer be paid by mistake. If it was paid in the meantime, Stripe
      // refuses and the webhook handles that payment as a late one.
      if (staleIntentId) {
        const oldId = staleIntentId;
        await withStripe("payment intent cancel", () =>
          gateway.cancelPaymentIntent(oldId, "abandoned"),
        );
      }
      return toIntentDto(details, created);
    },

    /**
     * The buyer lets go of the hold. The PaymentIntent is cancelled on Stripe FIRST (outside any
     * transaction), so it can never be paid afterwards; then the payment and the registration it
     * holds are ended together in one transaction and the seat is free again. Cancelling twice
     * answers the cancelled payment again. A payment that went through (or is being processed)
     * cannot be cancelled here: that is a refund.
     */
    async cancelMyPayment(
      actor: Actor,
      paymentId: string,
    ): Promise<PaymentStatusDto> {
      const details = await requireOwned(actor, paymentId);
      const { payment } = details;

      if (payment.status === "cancelled") return toStatusDto(details, now());
      if (payment.status !== "pending") throw alreadyPaid();

      if (payment.stripePaymentIntentId) {
        const intentId = payment.stripePaymentIntentId;
        const intent = await withStripe("payment intent retrieve", () =>
          gateway.retrievePaymentIntent(intentId),
        );
        if (intent?.status === "succeeded") throw alreadyPaid();
        if (intent?.status === "processing") {
          throw new ConflictError(
            "PAYMENT_PROCESSING",
            "Your payment is being processed and cannot be cancelled now",
          );
        }
        if (intent && intent.status !== "canceled") {
          await withStripe("payment intent cancel", () =>
            gateway.cancelPaymentIntent(intentId, "requested_by_customer"),
          );
        }
      }

      const at = now();
      await checkoutRepository.transaction(async (tx) => {
        // Locked: a webhook for this payment waits for us, or we wait for it.
        const locked = await checkoutRepository.lockById(tx, payment.id);
        if (!locked || locked.status !== "pending") return;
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
      });

      const fresh = await requireOwned(actor, paymentId);
      // The payment went through while we were cancelling: it is not cancelled, so say so.
      if (fresh.payment.status !== "cancelled") throw alreadyPaid();
      return toStatusDto(fresh, at);
    },
  };
}

export type PaymentCheckoutService = ReturnType<
  typeof createPaymentCheckoutService
>;

export const paymentCheckoutService = createPaymentCheckoutService({
  checkoutRepository: paymentCheckoutRepository,
  payoutAccountRepository,
  customers: stripeCustomerService,
  gateway: stripePaymentGateway,
  settlement: paymentSettlementService,
});
