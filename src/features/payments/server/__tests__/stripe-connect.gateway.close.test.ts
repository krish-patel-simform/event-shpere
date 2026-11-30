import { stripe } from "../stripe.client";
import { closeAccount } from "../stripe-connect.gateway";

jest.mock("server-only", () => ({}));
jest.mock("../../../../config/env", () => ({
  env: { STRIPE_SECRET_KEY: "sk_test_unit_test_key" },
}));

// The real Stripe client with its two network calls replaced: only what we SEND is checked.
type Accounts = typeof stripe.v2.core.accounts;
const retrieve = jest.spyOn(stripe.v2.core.accounts, "retrieve");
const close = jest.spyOn(stripe.v2.core.accounts, "close");

beforeEach(() => {
  retrieve.mockReset();
  close
    .mockReset()
    .mockResolvedValue({} as Awaited<ReturnType<Accounts["close"]>>);
});

describe("closeAccount", () => {
  it("passes the account's own applied configurations, which Stripe requires to close", async () => {
    retrieve.mockResolvedValue({
      id: "acct_123",
      applied_configurations: ["recipient"],
    } as Awaited<ReturnType<Accounts["retrieve"]>>);

    await closeAccount("acct_123");

    expect(retrieve).toHaveBeenCalledWith("acct_123");
    expect(close).toHaveBeenCalledWith("acct_123", {
      applied_configurations: ["recipient"],
    });
  });

  it("lists every configuration when the account has more than one", async () => {
    retrieve.mockResolvedValue({
      id: "acct_123",
      applied_configurations: ["recipient", "customer"],
    } as Awaited<ReturnType<Accounts["retrieve"]>>);

    await closeAccount("acct_123");

    expect(close).toHaveBeenCalledWith("acct_123", {
      applied_configurations: ["recipient", "customer"],
    });
  });

  it("closes nothing when the account cannot be read", async () => {
    retrieve.mockRejectedValue(new Error("not found"));

    await expect(closeAccount("acct_123")).rejects.toThrow("not found");
    expect(close).not.toHaveBeenCalled();
  });
});
