import "server-only";

import Stripe from "stripe";
import { env } from "../../../config/env";

/**
 * The ONLY file of payment-history that calls Stripe, and it makes one call: read the card behind a
 * paid PaymentIntent, for the receipt page. Nothing of Stripe's own objects leaves it: the caller
 * gets the brand and the last four digits, nothing else about the card. A Stripe failure throws;
 * the service decides what that means for the receipt (it is shown without its card line).
 */
const stripe = new Stripe(env.STRIPE_SECRET_KEY);

/** Stripe's brand word ("visa") and the last four digits. */
export type ReceiptCardView = { brand: string; last4: string };

function isMissing(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.code === "resource_missing"
  );
}

/**
 * The card of a PaymentIntent, read from its latest charge. Null when the intent has no card
 * charge (not paid yet, another payment method) or Stripe has no such id.
 */
export async function retrieveCardOfPaymentIntent(
  paymentIntentId: string,
): Promise<ReceiptCardView | null> {
  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ["latest_charge"],
    });
    const charge = intent.latest_charge;
    const card =
      charge && typeof charge !== "string"
        ? charge.payment_method_details?.card
        : null;
    if (!card?.brand || !card.last4) return null;
    return { brand: card.brand, last4: card.last4 };
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
