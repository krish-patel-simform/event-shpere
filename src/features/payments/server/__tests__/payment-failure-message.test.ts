import { failureMessageFor } from "../payment-failure-message";

describe("failureMessageFor", () => {
  it.each([
    ["insufficient_funds", /insufficient funds/i],
    ["expired_card", /expired/i],
    ["incorrect_cvc", /security code/i],
    ["invalid_cvc", /security code/i],
    ["incorrect_number", /card details are incorrect/i],
    ["invalid_expiry_year", /card details are incorrect/i],
    ["processing_error", /went wrong/i],
    ["payment_intent_authentication_failure", /verify this payment/i],
  ])("explains %s in plain words", (declineCode, expected) => {
    expect(failureMessageFor({ code: "card_declined", declineCode })).toMatch(
      expected,
    );
  });

  it("reads the decline code before the general code, because it is more specific", () => {
    expect(
      failureMessageFor({
        code: "card_declined",
        declineCode: "insufficient_funds",
      }),
    ).toMatch(/insufficient funds/i);
  });

  it("falls back to the general code when there is no decline code", () => {
    expect(
      failureMessageFor({
        code: "payment_intent_authentication_failure",
        declineCode: null,
      }),
    ).toMatch(/verify this payment/i);
  });

  it.each([
    "lost_card",
    "stolen_card",
    "pickup_card",
    "restricted_card",
    "fraudulent",
  ])(
    "gives the plain declined sentence for %s, never saying why (that would help card testers)",
    (declineCode) => {
      const message = failureMessageFor({ code: "card_declined", declineCode });

      expect(message).toBe("Your card was declined. Try another card.");
      expect(message).not.toMatch(/lost|stolen|fraud|restricted|pick/i);
    },
  );

  it("answers a generic sentence for an unknown code or no failure at all", () => {
    const generic =
      "Your payment did not go through. Try again or use another card.";

    expect(
      failureMessageFor({ code: "something_new", declineCode: null }),
    ).toBe(generic);
    expect(failureMessageFor({ code: null, declineCode: null })).toBe(generic);
    expect(failureMessageFor(null)).toBe(generic);
  });
});
