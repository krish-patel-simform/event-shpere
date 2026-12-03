// What a failed payout says to the organizer. Stripe gives a `failure_code` (a short word like
// "invalid_account_number") and a `failure_message` written for developers. We never show either:
// we show OUR words for the code, and a general sentence for a code we do not know, so a new Stripe
// code can never put raw text, or a blank, on the screen. Pure, so every code is tested alone.
//
// The codes are the ones Stripe documents on the Payout object (`failure_code`):
// https://docs.stripe.com/api/payouts/object#payout_object-failure_code
// Not every one has been seen in test mode yet (a failing test bank is still to be tried).

const GENERAL = "Your bank could not accept this payout.";

const WORDS: Record<string, string> = {
  account_closed: "The bank account is closed.",
  account_frozen: "The bank account is frozen.",
  bank_account_restricted: "The bank account cannot receive payouts.",
  bank_ownership_changed:
    "The bank account changed hands. Add the bank account again.",
  could_not_process: "The bank could not process the transfer.",
  debit_not_authorized: "The bank did not allow this transfer.",
  declined: "The bank declined the transfer.",
  incorrect_account_holder_address:
    "The address on the bank account does not match.",
  incorrect_account_holder_name: "The name on the bank account does not match.",
  incorrect_account_holder_tax_id:
    "The tax number on the bank account does not match.",
  insufficient_funds: "There was not enough money to send this payout.",
  invalid_account_number: "The bank account number is not valid.",
  invalid_currency: "The bank account cannot receive US dollars.",
  no_account: "The bank account could not be found.",
  unsupported_card: "The card cannot receive payouts.",
};

/** Our sentence for a failed payout's code; a general one when the code is missing or new. */
export function payoutFailureMessage(code: string | null): string {
  // Own keys only: a plain `WORDS[code]` would also answer inherited names like "toString".
  return code !== null && Object.hasOwn(WORDS, code)
    ? (WORDS[code] ?? GENERAL)
    : GENERAL;
}
