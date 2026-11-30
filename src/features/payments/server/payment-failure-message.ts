/** Why Stripe says the last card attempt failed: its raw codes, never its own wording. */
export type PaymentFailure = {
  code: string | null;
  declineCode: string | null;
};

const GENERIC =
  "Your payment did not go through. Try again or use another card.";
const DECLINED = "Your card was declined. Try another card.";

/**
 * The sentence the buyer sees for a failed card attempt. It is chosen from a fixed list by
 * Stripe's codes, so what Stripe wrote (which can name the card or the bank's reason) never
 * reaches the page. Reasons that point at fraud (lost, stolen, restricted, "fraudulent") get the
 * plain "declined" sentence on purpose: saying why would help someone testing stolen cards.
 * The decline code is the more specific of the two, so it is read first.
 */
export function failureMessageFor(failure: PaymentFailure | null): string {
  if (!failure) return GENERIC;
  const reason = failure.declineCode ?? failure.code;

  switch (reason) {
    case "insufficient_funds":
      return "Your card has insufficient funds. Try another card.";
    case "expired_card":
      return "Your card has expired. Try another card.";
    case "incorrect_cvc":
    case "invalid_cvc":
      return "The security code (CVC) is incorrect. Check it and try again.";
    case "incorrect_number":
    case "invalid_number":
    case "invalid_expiry_month":
    case "invalid_expiry_year":
      return "The card details are incorrect. Check them and try again.";
    case "payment_intent_authentication_failure":
    case "authentication_required":
      return "We could not verify this payment with your bank. Try again or use another card.";
    case "processing_error":
      return "Something went wrong while processing your card. Try again in a moment.";
    // Deliberately vague: see above.
    case "lost_card":
    case "stolen_card":
    case "pickup_card":
    case "restricted_card":
    case "fraudulent":
    case "card_declined":
    case "generic_decline":
    case "do_not_honor":
      return DECLINED;
    default:
      return GENERIC;
  }
}
