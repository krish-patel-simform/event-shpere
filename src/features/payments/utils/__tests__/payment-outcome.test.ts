import {
  outcomeOfConfirmation,
  type StripeConfirmation,
} from "../payment-outcome";

const intent = (status: string): StripeConfirmation => ({
  paymentIntent: { status },
});
const failure = (
  type: string,
  message?: string,
  intentStatus?: string,
): StripeConfirmation => ({
  error: {
    type,
    message,
    payment_intent: intentStatus ? { status: intentStatus } : undefined,
  },
});

describe("outcomeOfConfirmation: Stripe took the card", () => {
  it.each(["succeeded", "processing", "requires_capture"])(
    "a payment intent that is %s means confirming (never 'paid')",
    (status) => {
      expect(outcomeOfConfirmation(intent(status))).toEqual({
        kind: "confirming",
      });
    },
  );

  it("treats 'already paid' (the same payment paid in another tab) as confirming, not as a failure", () => {
    expect(
      outcomeOfConfirmation(
        failure("invalid_request_error", "Already succeeded", "succeeded"),
      ),
    ).toEqual({ kind: "confirming" });
  });
});

describe("outcomeOfConfirmation: the card was refused", () => {
  it("shows Stripe's own sentence for a card error", () => {
    expect(
      outcomeOfConfirmation(
        failure("card_error", "Your card has insufficient funds."),
      ),
    ).toEqual({
      kind: "declined",
      message: "Your card has insufficient funds.",
    });
  });

  it("shows Stripe's sentence for an incomplete form", () => {
    expect(
      outcomeOfConfirmation(
        failure("validation_error", "Your card number is incomplete."),
      ),
    ).toEqual({
      kind: "declined",
      message: "Your card number is incomplete.",
    });
  });

  it("uses a plain sentence when Stripe sent none", () => {
    const outcome = outcomeOfConfirmation(failure("card_error"));
    expect(outcome.kind).toBe("declined");
    if (outcome.kind === "declined") {
      expect(outcome.message).toMatch(/did not go through/);
    }
  });

  it("is declined when the intent is back to waiting for a card", () => {
    expect(outcomeOfConfirmation(intent("requires_payment_method")).kind).toBe(
      "declined",
    );
  });
});

describe("outcomeOfConfirmation: cannot tell", () => {
  it.each([
    ["a network failure", failure("api_connection_error", "Network down")],
    ["a Stripe outage", failure("api_error", "Try later")],
    [
      "an intent that cannot be paid any more",
      failure("invalid_request_error", "Canceled", "canceled"),
    ],
    ["an unknown intent state", intent("requires_action")],
    ["an answer with nothing in it", {} as StripeConfirmation],
  ])(
    "throws for %s, so the page does not call it a failure or invite a second try",
    (_name, result) => {
      expect(() => outcomeOfConfirmation(result)).toThrow();
    },
  );
});
