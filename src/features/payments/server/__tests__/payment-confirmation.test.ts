import { decideSucceeded, type SucceededFacts } from "../payment-confirmation";

jest.mock("server-only", () => ({}));

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;

/** A normal, open hold that was paid correctly: the default every test changes one thing of. */
const facts = (
  overrides: {
    payment?: Partial<SucceededFacts["payment"]>;
    intent?: Partial<SucceededFacts["intent"]>;
    registrationStatus?: SucceededFacts["registrationStatus"];
    earlierPaymentSucceeded?: boolean;
    hasLiveRefund?: boolean;
    eventOpen?: boolean;
    seatFree?: boolean;
  } = {},
): SucceededFacts => ({
  payment: {
    status: "pending",
    stripePaymentIntentId: "pi_1",
    totalAmount: 155_000,
    currency: "INR",
    platformFeeAmount: 5_000,
    expiresAt: new Date(NOW.getTime() + 10 * MINUTE),
    refundedAmount: 0,
    ...overrides.payment,
  },
  intent: {
    id: "pi_1",
    amountReceived: 155_000,
    currency: "inr",
    applicationFeeAmount: 5_000,
    ...overrides.intent,
  },
  registrationStatus: overrides.registrationStatus ?? "pending_payment",
  earlierPaymentSucceeded: overrides.earlierPaymentSucceeded ?? false,
  hasLiveRefund: overrides.hasLiveRefund ?? false,
  eventOpen: overrides.eventOpen ?? true,
  seatFree: overrides.seatFree ?? true,
  at: NOW,
});

describe("decideSucceeded", () => {
  describe("the normal payment", () => {
    it("confirms a correct payment while the hold is open, without needing a free seat", () => {
      // The held seat is already ours: the seat count includes the hold.
      expect(decideSucceeded(facts({ seatFree: false }))).toEqual({
        kind: "confirm",
      });
    });

    it("confirms a payment with no platform fee (a session seat)", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { totalAmount: 49_900, platformFeeAmount: 0 },
            intent: { amountReceived: 49_900, applicationFeeAmount: null },
          }),
        ),
      ).toEqual({ kind: "confirm" });
    });
  });

  describe("an intent that is not ours", () => {
    it("never confirms a different intent, whatever the row says: it gives its money back", () => {
      expect(decideSucceeded(facts({ intent: { id: "pi_other" } }))).toEqual({
        kind: "refund_extra",
        reason: "stray_intent",
      });
    });

    it("treats a payment with no stored intent as stray too", () => {
      expect(
        decideSucceeded(facts({ payment: { stripePaymentIntentId: null } })),
      ).toEqual({ kind: "refund_extra", reason: "stray_intent" });
    });

    it("checks the intent before anything else, even for a payment that is already done", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded" },
            registrationStatus: "registered",
            intent: { id: "pi_other" },
          }),
        ),
      ).toEqual({ kind: "refund_extra", reason: "stray_intent" });
    });

    it("gives a stray intent's money back whatever the amount, since no ticket belongs to it", () => {
      expect(
        decideSucceeded(
          facts({ intent: { id: "pi_other", amountReceived: 99_900 } }),
        ),
      ).toEqual({ kind: "refund_extra", reason: "stray_intent" });
    });

    it("only reports a stray intent that collected nothing: there is nothing to give back", () => {
      expect(
        decideSucceeded(
          facts({ intent: { id: "pi_other", amountReceived: 0 } }),
        ),
      ).toEqual({ kind: "stray_intent" });
    });
  });

  describe("a duplicate payment (the ticket is already there)", () => {
    it("gives the money back when another payment already holds the registration's ticket", () => {
      expect(
        decideSucceeded(facts({ registrationStatus: "registered" })),
      ).toEqual({ kind: "refund_extra", reason: "duplicate" });
    });

    it("does the same for a payment the sweep had cancelled (an old tab paid it later)", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "cancelled" },
            registrationStatus: "registered",
          }),
        ),
      ).toEqual({ kind: "refund_extra", reason: "duplicate" });
    });

    it("gives it back even when the hold ended or the event is over: the ticket is not at stake", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { expiresAt: new Date(NOW.getTime() - 5 * MINUTE) },
            registrationStatus: "registered",
            eventOpen: false,
            seatFree: false,
          }),
        ),
      ).toEqual({ kind: "refund_extra", reason: "duplicate" });
    });

    it("still checks the amount first: a wrong amount is a mismatch, never refunded by itself", () => {
      expect(
        decideSucceeded(
          facts({
            registrationStatus: "registered",
            intent: { amountReceived: 100 },
          }),
        ),
      ).toEqual({ kind: "amount_mismatch" });
    });

    it("repeats the refund of a duplicate that was marked paid but never given back", () => {
      // The first delivery committed the payment and the refund call failed: this is the retry.
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 0 },
            registrationStatus: "registered",
            earlierPaymentSucceeded: true,
          }),
        ),
      ).toEqual({ kind: "refund_extra", reason: "duplicate" });
    });

    it("leaves the REAL payment alone: no other payment came before it", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 0 },
            registrationStatus: "registered",
            earlierPaymentSucceeded: false,
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });

    it("does not refund a duplicate twice: once money has gone back there is nothing more to do", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 155_000 },
            registrationStatus: "registered",
            earlierPaymentSucceeded: true,
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });
  });

  describe("the money must be exactly what we asked for", () => {
    it.each([
      ["less received", { amountReceived: 150_000 }],
      ["more received", { amountReceived: 160_000 }],
      ["another currency", { currency: "usd" }],
      ["no fee taken", { applicationFeeAmount: null }],
      ["another fee", { applicationFeeAmount: 4_000 }],
    ])("is a mismatch with %s, so no ticket", (_name, intent) => {
      expect(decideSucceeded(facts({ intent }))).toEqual({
        kind: "amount_mismatch",
      });
    });

    it("compares the currency without caring about case (we store INR, Stripe says inr)", () => {
      expect(decideSucceeded(facts({ intent: { currency: "inr" } }))).toEqual({
        kind: "confirm",
      });
    });
  });

  describe("a payment that is already done", () => {
    it.each(["registered"] as const)(
      "leaves a succeeded payment with a %s ticket alone (a repeated delivery)",
      (registrationStatus) => {
        expect(
          decideSucceeded(
            facts({ payment: { status: "succeeded" }, registrationStatus }),
          ),
        ).toEqual({ kind: "nothing_to_do" });
      },
    );

    it("leaves a refunded payment alone", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "refunded", refundedAmount: 155_000 },
            registrationStatus: "cancelled",
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });

    it("repeats the refund for a payment that was paid, got no ticket and was never refunded", () => {
      // The earlier delivery committed the payment but the refund call failed: this is the retry.
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 0 },
            registrationStatus: "cancelled",
          }),
        ),
      ).toEqual({ kind: "refund", reason: "seat_gone" });
    });

    it("does not refund again once some money has gone back", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 150_000 },
            registrationStatus: "cancelled",
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });

    it("does not refund a second time while a refund is already pending (the user or organizer cancelled first)", () => {
      // refundedAmount is still 0: it only moves once Stripe confirms. The refunds row is the truth.
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 0 },
            registrationStatus: "cancelled",
            hasLiveRefund: true,
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });

    it("does not refund a duplicate a second time while its refund is already pending", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "succeeded", refundedAmount: 0 },
            registrationStatus: "registered",
            earlierPaymentSucceeded: true,
            hasLiveRefund: true,
          }),
        ),
      ).toEqual({ kind: "nothing_to_do" });
    });

    it("does not confirm twice: a pending payment on a registered ticket is a duplicate, not a second ticket", () => {
      const decision = decideSucceeded(
        facts({ registrationStatus: "registered" }),
      );
      expect(decision.kind).not.toBe("confirm");
      expect(decision).toEqual({ kind: "refund_extra", reason: "duplicate" });
    });
  });

  describe("the event", () => {
    it("refunds, never confirming, when the event was cancelled meanwhile", () => {
      expect(decideSucceeded(facts({ eventOpen: false }))).toEqual({
        kind: "refund",
        reason: "event_closed",
      });
    });

    it("refunds when the event is over, even with the hold still open", () => {
      expect(
        decideSucceeded(facts({ eventOpen: false, seatFree: true })),
      ).toEqual({ kind: "refund", reason: "event_closed" });
    });
  });

  describe("a late payment (the hold ended)", () => {
    const ended = { expiresAt: new Date(NOW.getTime() - 5 * MINUTE) };

    it("takes the seat back when it is still free, though the hold already ran out", () => {
      expect(
        decideSucceeded(facts({ payment: ended, seatFree: true })),
      ).toEqual({ kind: "confirm" });
    });

    it("refunds when someone else took the seat after the hold ran out", () => {
      expect(
        decideSucceeded(facts({ payment: ended, seatFree: false })),
      ).toEqual({ kind: "refund", reason: "seat_gone" });
    });

    it("treats a payment the sweep already cancelled the same way: seat free, confirm", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "cancelled" },
            registrationStatus: "cancelled",
            seatFree: true,
          }),
        ),
      ).toEqual({ kind: "confirm" });
    });

    it("refunds a cancelled payment when its seat is gone", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { status: "cancelled" },
            registrationStatus: "cancelled",
            seatFree: false,
          }),
        ),
      ).toEqual({ kind: "refund", reason: "seat_gone" });
    });

    it("needs a free seat even if the registration is still pending and the hold ended a moment ago", () => {
      expect(
        decideSucceeded(
          facts({
            payment: { expiresAt: new Date(NOW.getTime() - 1) },
            registrationStatus: "pending_payment",
            seatFree: false,
          }),
        ),
      ).toEqual({ kind: "refund", reason: "seat_gone" });
    });

    it("checks the amount first: a late payment of the wrong amount is a mismatch, not a refund", () => {
      expect(
        decideSucceeded(
          facts({
            payment: ended,
            seatFree: false,
            intent: { amountReceived: 100 },
          }),
        ),
      ).toEqual({ kind: "amount_mismatch" });
    });
  });
});
