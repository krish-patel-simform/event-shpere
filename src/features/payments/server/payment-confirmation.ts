import "server-only";
import type { EventRegistration, Payment } from "../../../db/schemas";
import type { PaymentIntentView } from "./stripe-payment.gateway";

/** What the webhook knows when Stripe says "this PaymentIntent succeeded". */
export type SucceededFacts = {
  /** Our row, read under the locks. */
  payment: Pick<
    Payment,
    | "status"
    | "stripePaymentIntentId"
    | "totalAmount"
    | "currency"
    | "platformFeeAmount"
    | "expiresAt"
    | "refundedAmount"
  >;
  /** What Stripe reports. It can be out of date, so it is only compared with our row. */
  intent: Pick<
    PaymentIntentView,
    "id" | "amountReceived" | "currency" | "applicationFeeAmount"
  >;
  /**
   * The status of the registration the payment pays for: the event registration of a ticket, or
   * the session registration of a session seat (they share one status enum).
   */
  registrationStatus: EventRegistration["status"];
  /**
   * Another payment of the same registration succeeded before this one (see
   * `hasEarlierSucceededPayment`). Only asked for a payment that is already `succeeded` on a
   * registered ticket, to tell the real payment from a duplicate whose refund is being retried.
   */
  earlierPaymentSucceeded: boolean;
  /**
   * The payment already owes or got a refund (pending or succeeded in `refunds`). The payment's
   * `refundedAmount` only moves once Stripe confirms, so it lags behind: a user or organizer
   * cancel has queued the refund while `refundedAmount` is still 0. Only asked for a payment that
   * is already `succeeded`; a late webhook must not refund such a payment a second time.
   */
  hasLiveRefund: boolean;
  /**
   * What is being bought can still be given: for a ticket the event is not cancelled and not
   * over; for a session seat also the session is scheduled (not cancelled) and has not started.
   */
  eventOpen: boolean;
  /**
   * There is room for THIS registration right now (its own seat not counted): the event's
   * capacity for a ticket, the hall's capacity for a session seat.
   */
  seatFree: boolean;
  at: Date;
};

/**
 * What to do about a successful payment:
 * - `nothing_to_do`: already handled (a repeated or out-of-order delivery).
 * - `stray_intent`: an intent that is not the payment's own succeeded but collected nothing: only
 *   reported.
 * - `amount_mismatch`: Stripe collected something other than our row says. No ticket; reported.
 * - `confirm`: the money is right and a seat is there: issue the ticket.
 * - `refund`: the money is right but there is no seat for it (taken by someone else after the
 *   hold ended, or the event was cancelled / is over): the buyer is refunded, no ticket.
 * - `refund_extra`: money arrived that no ticket needs, while the buyer's registration is fine
 *   (or belongs to another intent): it is given back in full and the registration is NOT touched.
 *   `duplicate` = the registration already holds its ticket (paid by another payment, or free);
 *   `stray_intent` = an old or replaced intent of the payment got paid.
 */
export type SucceededDecision =
  | { kind: "nothing_to_do" }
  | { kind: "stray_intent" }
  | { kind: "amount_mismatch" }
  | { kind: "confirm" }
  | { kind: "refund"; reason: "event_closed" | "seat_gone" }
  | { kind: "refund_extra"; reason: "duplicate" | "stray_intent" };

/**
 * Decides, from facts only (no database, no Stripe), what a `payment_intent.succeeded` means for
 * our payment. The order matters and each step is a rule of the money flow:
 *
 * 1. A different intent than ours never becomes a ticket, whatever our row says. If it really
 *    collected money, that money goes back in full (`refund_extra`): no ticket belongs to it.
 * 2. A payment that is already done is left alone, except:
 *    - one that was paid but got no ticket and no refund yet: a retry of a failed refund;
 *    - one that is a DUPLICATE (another payment of the registration came first) with nothing given
 *      back yet: a retry of a failed duplicate refund. The first payment is the real one.
 * 3. The amount, currency and platform fee must be exactly what we asked for.
 * 4. A registration that already holds its ticket takes no second payment: the new money is a
 *    duplicate and goes back in full, the ticket stays.
 * 5. A cancelled event or a finished one takes no ticket.
 * 6. While the hold is open the seat is ours by construction. After it ended (or was released) the
 *    seat is only ours if nobody took it meanwhile.
 */
export function decideSucceeded(facts: SucceededFacts): SucceededDecision {
  const { payment, intent, registrationStatus, at } = facts;

  if (payment.stripePaymentIntentId !== intent.id) {
    // Money for an intent that has no ticket: give it back. Nothing collected: only report it.
    return intent.amountReceived > 0
      ? { kind: "refund_extra", reason: "stray_intent" }
      : { kind: "stray_intent" };
  }

  // Money already went back (all or part of it): nothing more to decide for this payment.
  if (
    payment.status === "refunded" ||
    payment.status === "partially_refunded"
  ) {
    return { kind: "nothing_to_do" };
  }
  if (payment.status === "succeeded") {
    // Money is already on its way back (a refund row is pending or done): refunding again here
    // would send a second refund for the same charge.
    const refundOwed = payment.refundedAmount > 0 || facts.hasLiveRefund;
    if (registrationStatus === "registered") {
      // The real payment (nothing to do), or a duplicate whose refund did not finish.
      return facts.earlierPaymentSucceeded && !refundOwed
        ? { kind: "refund_extra", reason: "duplicate" }
        : { kind: "nothing_to_do" };
    }
    // Paid, but no ticket and nothing given back yet: the refund still has to happen.
    return !refundOwed
      ? { kind: "refund", reason: "seat_gone" }
      : { kind: "nothing_to_do" };
  }

  const expectedFee = payment.platformFeeAmount;
  if (
    intent.amountReceived !== payment.totalAmount ||
    intent.currency !== payment.currency.toLowerCase() ||
    (intent.applicationFeeAmount ?? 0) !== expectedFee
  ) {
    return { kind: "amount_mismatch" };
  }

  // The ticket is already there (paid by another payment, or complimentary): this money is extra.
  if (registrationStatus === "registered") {
    return { kind: "refund_extra", reason: "duplicate" };
  }
  if (!facts.eventOpen) return { kind: "refund", reason: "event_closed" };

  const holdIsOpen =
    payment.status === "pending" &&
    registrationStatus === "pending_payment" &&
    payment.expiresAt > at;
  if (holdIsOpen) return { kind: "confirm" };

  return facts.seatFree
    ? { kind: "confirm" }
    : { kind: "refund", reason: "seat_gone" };
}
