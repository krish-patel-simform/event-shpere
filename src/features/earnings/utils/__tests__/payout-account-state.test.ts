import { payoutAccountState } from "../payout-account-state";

const flags = (
  over: Partial<Parameters<typeof payoutAccountState>[0]> = {},
) => ({
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disconnectedAt: null,
  ...over,
});

describe("payoutAccountState", () => {
  it("is not_connected when the organizer has no open account", () => {
    expect(payoutAccountState(null)).toBe("not_connected");
  });

  it("is active when transfers and payouts are both on", () => {
    expect(payoutAccountState(flags())).toBe("active");
  });

  it("is disconnected when the organizer paused it, whatever Stripe says", () => {
    expect(
      payoutAccountState(flags({ disconnectedAt: new Date("2026-11-20") })),
    ).toBe("disconnected");
  });

  it("asks to connect while onboarding is not finished", () => {
    expect(
      payoutAccountState(
        flags({
          detailsSubmitted: false,
          transfersEnabled: false,
          payoutsEnabled: false,
        }),
      ),
    ).toBe("not_connected");
  });

  it("is restricted when the details are in but Stripe holds back transfers or payouts", () => {
    expect(payoutAccountState(flags({ transfersEnabled: false }))).toBe(
      "restricted",
    );
    expect(payoutAccountState(flags({ payoutsEnabled: false }))).toBe(
      "restricted",
    );
  });
});
