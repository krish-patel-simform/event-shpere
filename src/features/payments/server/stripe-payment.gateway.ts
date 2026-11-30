import "server-only";

import Stripe from "stripe";
import { stripe } from "./stripe.client";

/**
 * The ONLY file that calls Stripe for payments (PaymentIntents and the payment webhooks).
 * Nothing of Stripe's own objects leaves it: callers get these small views. A Stripe failure
 * throws; the service wraps it (log without data, generic 503), exactly like the other gateways.
 * Refunds follow the two rules in docs/payment-refund-flow.md: organizer cancels = everything
 * back, user cancels = ticket price only.
 */

/** Stripe's lifecycle of one PaymentIntent. */
export type PaymentIntentStatus = Stripe.PaymentIntent.Status;

/** What the services and the webhook need from a PaymentIntent. */
export type PaymentIntentView = {
  id: string;
  status: PaymentIntentStatus;
  /** What was asked of the buyer, in the smallest unit (cents). */
  amount: number;
  /** What Stripe really collected so far. The webhook compares it with our `total_amount`. */
  amountReceived: number;
  /** Lowercase, as Stripe writes it (`usd`). */
  currency: string;
  customerId: string | null;
  /** The platform fee Stripe will keep. Null when none was set. */
  applicationFeeAmount: number | null;
  /** The organizer's connected account (`acct_...`) that receives the transfer. */
  destinationAccountId: string | null;
  /** Our id, written at creation. Never trusted alone: the webhook re-reads our own row. */
  metadata: { paymentId: string | null };
  /**
   * The secret Stripe.js needs. Present when Stripe returns it (create, retrieve), and it goes
   * straight to the buyer's browser: it is never stored and never logged.
   */
  clientSecret: string | null;
  /** Why the last attempt failed (declined card, ...). Raw Stripe codes, mapped by the service. */
  lastError: { code: string | null; declineCode: string | null } | null;
};

/** `customer`, `transfer_data.destination`, ... are an id, an expanded object or null. */
function idOf(
  value: string | { id: string } | null | undefined,
): string | null {
  return typeof value === "string" ? value : (value?.id ?? null);
}

function toView(intent: Stripe.PaymentIntent): PaymentIntentView {
  const error = intent.last_payment_error;
  return {
    id: intent.id,
    status: intent.status,
    amount: intent.amount,
    amountReceived: intent.amount_received,
    currency: intent.currency,
    customerId: idOf(intent.customer),
    applicationFeeAmount: intent.application_fee_amount,
    destinationAccountId: idOf(intent.transfer_data?.destination),
    metadata: { paymentId: intent.metadata?.payment_id ?? null },
    clientSecret: intent.client_secret,
    lastError: error
      ? { code: error.code ?? null, declineCode: error.decline_code ?? null }
      : null,
  };
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.code === "resource_missing"
  );
}

export type CreatePaymentIntentInput = {
  /** Our `payments.id`. Written to Stripe's metadata so the webhook can find our row. */
  paymentId: string;
  userId: string;
  eventId: string;
  /** Set for a session seat: the session the money is for (the event id is still its event's). */
  sessionId?: string;
  /** `payments.total_amount`: price + platform fee, in cents. Never from the client. */
  amount: number;
  /** Three capital letters from our row (`USD`); Stripe wants lowercase. */
  currency: string;
  customerId: string;
  /** `payments.platform_fee_amount`. 0 = no fee: the field is then left out (Stripe needs > 0). */
  platformFeeAmount: number;
  /** The organizer's `acct_...`: where `amount - fee` goes. */
  destinationAccountId: string;
  /**
   * Same key on a retry = Stripe returns the first intent, not a second one. It is the payment id,
   * so the parameters must never change for the same payment.
   */
  idempotencyKey: string;
};

/**
 * Creates the PaymentIntent for one payment: a DESTINATION CHARGE. The buyer pays `amount`;
 * Stripe moves `amount - platformFeeAmount` to the organizer's account and the platform keeps the
 * fee. Cards only, like the saved cards (no wallets, no UPI). `transfer_data.amount` is not set:
 * Stripe works the transfer out from the fee. `on_behalf_of` is not used (see the Phase 0
 * decisions): the platform and the organizer account are both in the US.
 *
 * Call it OUTSIDE any database transaction.
 */
export async function createPaymentIntent(
  input: CreatePaymentIntentInput,
): Promise<PaymentIntentView> {
  const intent = await stripe.paymentIntents.create(
    {
      amount: input.amount,
      currency: input.currency.toLowerCase(),
      customer: input.customerId,
      // Cards only (the field is called this in the installed SDK types, as for the SetupIntent).
      allowed_payment_method_types: ["card"],
      transfer_data: { destination: input.destinationAccountId },
      ...(input.platformFeeAmount > 0
        ? { application_fee_amount: input.platformFeeAmount }
        : {}),
      metadata: {
        payment_id: input.paymentId,
        user_id: input.userId,
        event_id: input.eventId,
        ...(input.sessionId ? { session_id: input.sessionId } : {}),
      },
    },
    { idempotencyKey: input.idempotencyKey },
  );
  return toView(intent);
}

/** Reads a PaymentIntent back. Null when Stripe has no such id. */
export async function retrievePaymentIntent(
  paymentIntentId: string,
): Promise<PaymentIntentView | null> {
  try {
    return toView(await stripe.paymentIntents.retrieve(paymentIntentId));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Why an intent is cancelled, as Stripe records it. */
export type CancellationReason =
  "abandoned" | "duplicate" | "requested_by_customer";

/**
 * Cancels an unpaid PaymentIntent so it can never be paid later. Stripe refuses when it is already
 * `succeeded`, `canceled` or `processing`: that error is thrown, and the caller (which looked at
 * the status first) decides what it means.
 */
export async function cancelPaymentIntent(
  paymentIntentId: string,
  reason: CancellationReason,
): Promise<PaymentIntentView> {
  return toView(
    await stripe.paymentIntents.cancel(paymentIntentId, {
      cancellation_reason: reason,
    }),
  );
}

/** What the caller keeps of a refund. The money only counts as refunded after the webhook. */
export type RefundView = { id: string; status: string | null };

/**
 * Stripe REFUSED a refund and asking again will not change that (a 4xx "invalid request": the
 * charge is already refunded, the organizer's balance cannot cover the reversal, ...). The caller
 * marks the refund failed for an admin. Every other failure (network, Stripe down, rate limit)
 * is thrown as it is and the refund stays pending for the next try.
 */
export class RefundRejectedError extends Error {
  constructor(
    /** Stripe's error code (`charge_already_refunded`, ...) or "unknown". Never personal data. */
    readonly code: string,
  ) {
    super(`Stripe refused the refund: ${code}`);
    this.name = "RefundRejectedError";
  }
}

/** A 4xx from Stripe is a refusal; anything else is rethrown untouched (see RefundRejectedError). */
function rethrowRefusal(error: unknown): never {
  if (error instanceof Stripe.errors.StripeInvalidRequestError) {
    throw new RefundRejectedError(error.code ?? "unknown");
  }
  throw error;
}

export type RefundFullInput = {
  paymentIntentId: string;
  /** Our `payments.id`, kept in the refund's metadata for support lookups. */
  paymentId: string;
  /** Did this payment carry a platform fee? Every payment does; false only when the fee row is 0. */
  hasPlatformFee: boolean;
  /** Same key on a retry = one refund, not two. Built from our own ids by the caller. */
  idempotencyKey: string;
};

/**
 * The ORGANIZER cancels (or we do): the buyer gets EVERYTHING back, ticket and platform fee. One
 * call: when the whole charge is refunded Stripe reverses the whole transfer, and
 * `refund_application_fee` returns the fee too (sent only when there is a fee).
 * Confirmed by the `charge.refunded` webhook, never by this answer.
 */
export async function refundFullPayment(
  input: RefundFullInput,
): Promise<RefundView> {
  try {
    const refund = await stripe.refunds.create(
      {
        payment_intent: input.paymentIntentId,
        reverse_transfer: true,
        ...(input.hasPlatformFee ? { refund_application_fee: true } : {}),
        metadata: { payment_id: input.paymentId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { id: refund.id, status: refund.status };
  } catch (error) {
    return rethrowRefusal(error);
  }
}

export type RefundTicketOnlyInput = {
  paymentIntentId: string;
  paymentId: string;
  /** `payments.item_amount`: the ticket price. The platform fee is NOT refunded. */
  amount: number;
  idempotencyKey: string;
};

/**
 * The REGISTERED USER cancels: refund the ticket price only, as ONE call with
 * `reverse_transfer: true` and no `refund_application_fee`.
 *
 * Verified in Stripe test mode (2026-11-26): the transfer to the organizer is the WHOLE charge and
 * the platform fee is collected back from the organizer as a separate application fee. Reversing
 * the transfer in proportion to a ticket-price refund therefore takes back exactly what the
 * organizer netted (the organizer ends at 0) and the platform keeps its fee. Stripe's own
 * processing fee on the charge is not returned. See docs/payment-refund-flow.md.
 */
export async function refundTicketOnly(
  input: RefundTicketOnlyInput,
): Promise<RefundView> {
  try {
    const refund = await stripe.refunds.create(
      {
        payment_intent: input.paymentIntentId,
        amount: input.amount,
        reverse_transfer: true,
        metadata: { payment_id: input.paymentId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { id: refund.id, status: refund.status };
  } catch (error) {
    return rethrowRefusal(error);
  }
}

/** A refund as Stripe reports it now: what the job needs to confirm or fail one of ours. */
export type RefundStateView = {
  id: string;
  /** Stripe's own word: pending, requires_action, succeeded, failed, canceled. */
  status: string | null;
  amount: number;
  failureReason: string | null;
};

/** Reads one refund back from Stripe. Null when Stripe has no such id. */
export async function retrieveRefund(
  refundId: string,
): Promise<RefundStateView | null> {
  try {
    const refund = await stripe.refunds.retrieve(refundId);
    return {
      id: refund.id,
      status: refund.status,
      amount: refund.amount,
      failureReason: refund.failure_reason ?? null,
    };
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** What `charge.refunded` says: which PaymentIntent, and how much of it has gone back IN TOTAL. */
export type ChargeRefundView = {
  paymentIntentId: string | null;
  /** The running total refunded on the charge (cents), not just the latest refund. */
  amountRefunded: number;
};

/** What `refund.failed` says: which refund, and why. */
export type FailedRefundView = {
  id: string;
  failureReason: string | null;
};

/** A verified payment webhook event: what happened, and the object it is about (if any). */
export type VerifiedPaymentEvent = {
  id: string;
  type: string;
  /** Set for the `payment_intent.*` events, null for every other type. */
  paymentIntent: PaymentIntentView | null;
  /** Set for `charge.refunded`, null for every other type. */
  charge: ChargeRefundView | null;
  /** Set for `refund.failed`, null for every other type. */
  refund: FailedRefundView | null;
};

/**
 * Checks the Stripe-Signature of a payment webhook against the RAW body and returns the event.
 * Throws when the signature is wrong or too old: the caller answers 400. A snapshot event carries
 * the object itself, but it can be out of date by the time it arrives, so the handler still
 * compares it with our own row before acting.
 */
export function verifyPaymentEvent(
  rawBody: string,
  signature: string,
  secret: string,
): VerifiedPaymentEvent {
  const event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  const object = event.data.object as unknown;
  return {
    id: event.id,
    type: event.type,
    paymentIntent: event.type.startsWith("payment_intent.")
      ? toView(object as Stripe.PaymentIntent)
      : null,
    charge:
      event.type === "charge.refunded"
        ? {
            paymentIntentId: idOf((object as Stripe.Charge).payment_intent),
            amountRefunded: (object as Stripe.Charge).amount_refunded,
          }
        : null,
    refund:
      event.type === "refund.failed"
        ? {
            id: (object as Stripe.Refund).id,
            failureReason: (object as Stripe.Refund).failure_reason ?? null,
          }
        : null,
  };
}
