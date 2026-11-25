import { maskStripeAccountId } from "../payout-account.dto";

jest.mock("server-only", () => ({}));

describe("maskStripeAccountId", () => {
  it("keeps the start and the end so the account can be found in the Stripe dashboard", () => {
    expect(maskStripeAccountId("acct_1QxYzAbCdEf8Hx2")).toBe("acct_1Q•••8Hx2");
  });

  it("never contains the middle of the id", () => {
    expect(maskStripeAccountId("acct_1QxYzAbCdEf8Hx2")).not.toContain(
      "xYzAbCdEf",
    );
  });

  it("hides a too-short id completely", () => {
    expect(maskStripeAccountId("acct_1")).toBe("acct_•••");
  });
});
