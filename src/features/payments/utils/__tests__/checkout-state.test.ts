import { canStillPay, checkoutKindOf } from "../checkout-state";

type Facts = Parameters<typeof checkoutKindOf>[0];

const facts = (over: Partial<Facts> = {}): Facts => ({
  status: "pending",
  expired: false,
  failureMessage: null,
  registrationStatus: "pending_payment",
  ...over,
});

describe("checkoutKindOf", () => {
  it("is ready for a pending payment with time left and no failure", () => {
    expect(checkoutKindOf(facts())).toBe("ready");
  });

  it("is declined when the last attempt failed and the hold is still running", () => {
    expect(
      checkoutKindOf(facts({ failureMessage: "Your card was declined." })),
    ).toBe("declined");
  });

  it("is hold_ended for a pending payment past its end, even with a failure message", () => {
    expect(checkoutKindOf(facts({ expired: true }))).toBe("hold_ended");
    expect(
      checkoutKindOf(facts({ expired: true, failureMessage: "Declined." })),
    ).toBe("hold_ended");
  });

  it("is hold_ended for a cancelled payment", () => {
    expect(
      checkoutKindOf(
        facts({ status: "cancelled", registrationStatus: "cancelled" }),
      ),
    ).toBe("hold_ended");
  });

  it("is paid only when the money is confirmed AND the buyer holds the seat", () => {
    expect(
      checkoutKindOf(
        facts({ status: "succeeded", registrationStatus: "registered" }),
      ),
    ).toBe("paid");
  });

  it("is paid_no_seat when the money arrived but there is no registration, so it never says 'You are registered'", () => {
    expect(
      checkoutKindOf(
        facts({ status: "succeeded", registrationStatus: "cancelled" }),
      ),
    ).toBe("paid_no_seat");
    expect(
      checkoutKindOf(
        facts({ status: "succeeded", registrationStatus: "pending_payment" }),
      ),
    ).toBe("paid_no_seat");
  });

  it("is refunded for a payment given back", () => {
    expect(
      checkoutKindOf(
        facts({ status: "refunded", registrationStatus: "cancelled" }),
      ),
    ).toBe("refunded");
  });
});

describe("canStillPay", () => {
  it("shows the card form only for ready and declined", () => {
    expect(canStillPay("ready")).toBe(true);
    expect(canStillPay("declined")).toBe(true);
    for (const kind of [
      "paid",
      "paid_no_seat",
      "refunded",
      "hold_ended",
    ] as const) {
      expect(canStillPay(kind)).toBe(false);
    }
  });
});
