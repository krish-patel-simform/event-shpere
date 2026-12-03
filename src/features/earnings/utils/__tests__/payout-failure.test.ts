import { payoutFailureMessage } from "../payout-failure";

const GENERAL = "Your bank could not accept this payout.";

describe("payoutFailureMessage", () => {
  it.each([
    ["account_closed", "The bank account is closed."],
    ["account_frozen", "The bank account is frozen."],
    ["invalid_account_number", "The bank account number is not valid."],
    [
      "incorrect_account_holder_name",
      "The name on the bank account does not match.",
    ],
    ["insufficient_funds", "There was not enough money to send this payout."],
    ["no_account", "The bank account could not be found."],
  ])("says our words for %s", (code, words) => {
    expect(payoutFailureMessage(code)).toBe(words);
  });

  it("says a general sentence when Stripe gave no code", () => {
    expect(payoutFailureMessage(null)).toBe(GENERAL);
  });

  it("says a general sentence for a code we do not know, never the raw code", () => {
    const words = payoutFailureMessage("a_brand_new_stripe_code");
    expect(words).toBe(GENERAL);
    expect(words).not.toContain("a_brand_new_stripe_code");
  });

  it("does not treat an object property name as a code", () => {
    // A plain lookup table would answer "toString" with a function.
    expect(payoutFailureMessage("toString")).toBe(GENERAL);
    expect(payoutFailureMessage("constructor")).toBe(GENERAL);
  });
});
