import { toPayoutAccountSnapshot } from "../payout-account.mapper";
import type { StripeAccount } from "../stripe-connect.gateway";

// Only the fields the mapper reads; the cast is the single place we fake an Account.
const account = (over: Record<string, unknown> = {}) =>
  ({
    closed: false,
    requirements: { entries: [] },
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { status: "active", status_details: [] },
            payouts: { status: "active", status_details: [] },
          },
        },
      },
    },
    ...over,
  }) as unknown as StripeAccount;

const recipient = (stripeBalance: Record<string, unknown>) => ({
  recipient: { capabilities: { stripe_balance: stripeBalance } },
});

describe("toPayoutAccountSnapshot", () => {
  it("reads an active account", () => {
    expect(toPayoutAccountSnapshot(account())).toEqual({
      transfersEnabled: true,
      payoutsEnabled: true,
      detailsSubmitted: true,
      disabledReason: null,
      closed: false,
    });
  });

  const entry = (
    awaitingActionFrom: "user" | "stripe",
    deadlineStatus: "currently_due" | "eventually_due" | "past_due",
  ) => ({
    awaiting_action_from: awaitingActionFrom,
    minimum_deadline: { status: deadlineStatus },
  });

  it.each(["currently_due", "past_due"] as const)(
    "is not submitted while the user owes something that is %s",
    (deadlineStatus) => {
      const snapshot = toPayoutAccountSnapshot(
        account({ requirements: { entries: [entry("user", deadlineStatus)] } }),
      );
      expect(snapshot.detailsSubmitted).toBe(false);
    },
  );

  it("is submitted when the only thing left for the user is due later", () => {
    const snapshot = toPayoutAccountSnapshot(
      account({
        requirements: { entries: [entry("user", "eventually_due")] },
      }),
    );
    expect(snapshot.detailsSubmitted).toBe(true);
  });

  it("is submitted when only Stripe has to act, even if it is due now", () => {
    const snapshot = toPayoutAccountSnapshot(
      account({
        requirements: { entries: [entry("stripe", "currently_due")] },
      }),
    );
    expect(snapshot.detailsSubmitted).toBe(true);
  });

  it("is not submitted if any one due requirement waits on the user, among others", () => {
    const snapshot = toPayoutAccountSnapshot(
      account({
        requirements: {
          entries: [
            entry("stripe", "currently_due"),
            entry("user", "eventually_due"),
            entry("user", "currently_due"),
          ],
        },
      }),
    );
    expect(snapshot.detailsSubmitted).toBe(false);
  });

  it("gives Stripe's reason when transfers are restricted", () => {
    const snapshot = toPayoutAccountSnapshot(
      account({
        configuration: recipient({
          stripe_transfers: {
            status: "restricted",
            status_details: [{ code: "requirements_past_due" }],
          },
        }),
      }),
    );
    expect(snapshot.transfersEnabled).toBe(false);
    expect(snapshot.disabledReason).toBe("requirements_past_due");
  });

  it("is not enabled while the capability is still pending", () => {
    const snapshot = toPayoutAccountSnapshot(
      account({
        configuration: recipient({
          stripe_transfers: { status: "pending", status_details: [] },
        }),
      }),
    );
    expect(snapshot.transfersEnabled).toBe(false);
    expect(snapshot.payoutsEnabled).toBe(false);
    expect(snapshot.disabledReason).toBeNull();
  });

  it("treats an account without the recipient configuration as not enabled", () => {
    const snapshot = toPayoutAccountSnapshot(account({ configuration: {} }));
    expect(snapshot.transfersEnabled).toBe(false);
    expect(snapshot.payoutsEnabled).toBe(false);
  });

  it("marks a closed account", () => {
    expect(toPayoutAccountSnapshot(account({ closed: true })).closed).toBe(
      true,
    );
  });
});
