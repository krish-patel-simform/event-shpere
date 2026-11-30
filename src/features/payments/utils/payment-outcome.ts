import type { PayOutcome } from "../types/pay-outcome";

/**
 * The part of Stripe.js's answer (`confirmCardPayment` / `confirmPayment`) this file reads. Stripe's
 * own `PaymentIntentResult` fits it, and a test can build one without Stripe.
 */
export type StripeConfirmation = {
  error?: {
    type: string;
    message?: string;
    payment_intent?: { status: string };
  };
  paymentIntent?: { status: string };
};

/** Said when the card was refused without a reason fit to show. */
const GENERIC_DECLINE =
  "Your payment did not go through. Check the details or try another card.";

/** Statuses where the money is taken or on its way: the webhook will say the rest. */
const MONEY_TAKEN = new Set(["succeeded", "processing", "requires_capture"]);

/**
 * Turns what Stripe.js answered into what the page does next. It never says "paid": at most
 * `confirming`, because only the webhook confirms money.
 *
 * - Taken or on its way (also when the same payment was already paid in another tab): confirming.
 * - The bank refused the card, or the form was incomplete: `declined`, with Stripe's sentence
 *   (written for the buyer). The same payment can be tried again.
 * - Anything else (network, Stripe down, an intent that is no longer payable) is NOT called a
 *   failure: the card may or may not have been charged, so it THROWS and the page says it cannot
 *   tell, instead of inviting a second try.
 */
export function outcomeOfConfirmation(result: StripeConfirmation): PayOutcome {
  const { error, paymentIntent } = result;

  if (error) {
    if (error.payment_intent && MONEY_TAKEN.has(error.payment_intent.status)) {
      return { kind: "confirming" };
    }
    if (error.type === "card_error" || error.type === "validation_error") {
      return { kind: "declined", message: error.message || GENERIC_DECLINE };
    }
    throw new Error(`Stripe could not confirm the payment (${error.type})`);
  }

  if (paymentIntent && MONEY_TAKEN.has(paymentIntent.status)) {
    return { kind: "confirming" };
  }
  if (paymentIntent?.status === "requires_payment_method") {
    return { kind: "declined", message: GENERIC_DECLINE };
  }
  throw new Error(
    `Stripe left the payment in an unexpected state (${paymentIntent?.status ?? "none"})`,
  );
}
