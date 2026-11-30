import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";

/**
 * What the checkout page shows, decided from what OUR server says about the payment (never from
 * what the browser or Stripe's form reported):
 * - `ready`: waiting for a card.
 * - `declined`: the last card attempt failed; the same payment can be tried again.
 * - `paid`: the webhook confirmed the money and the buyer holds the seat.
 * - `paid_no_seat`: money arrived after the seat was lost; it is being given back in full.
 * - `refunded`: the whole payment was given back.
 * - `partly_refunded`: part of it was given back (the buyer cancelled: the price came back and the
 *   platform fee stayed).
 * - `hold_ended`: never paid and the hold is over (cancelled, or pending past its end).
 */
export type CheckoutKind =
  | "ready"
  | "declined"
  | "paid"
  | "paid_no_seat"
  | "refunded"
  | "partly_refunded"
  | "hold_ended";

type CheckoutFacts = Pick<
  PaymentStatusDto,
  "status" | "expired" | "failureMessage" | "registrationStatus"
>;

export function checkoutKindOf(payment: CheckoutFacts): CheckoutKind {
  switch (payment.status) {
    case "refunded":
      return "refunded";
    case "partially_refunded":
      return "partly_refunded";
    case "succeeded":
      return payment.registrationStatus === "registered"
        ? "paid"
        : "paid_no_seat";
    case "cancelled":
      return "hold_ended";
    case "pending":
      if (payment.expired) return "hold_ended";
      return payment.failureMessage ? "declined" : "ready";
  }
}

/** The kinds where the payment is over: the card form is replaced by a result screen. */
export type FinishedCheckoutKind = Exclude<CheckoutKind, "ready" | "declined">;

/** The buyer can still pay: the form (card list and Pay button) is on screen. */
export function canStillPay(kind: CheckoutKind): kind is "ready" | "declined" {
  return kind === "ready" || kind === "declined";
}
