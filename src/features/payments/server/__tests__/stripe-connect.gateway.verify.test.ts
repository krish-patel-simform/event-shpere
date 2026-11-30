import { stripe } from "../stripe.client";
import { verifyNotification } from "../stripe-connect.gateway";

jest.mock("server-only", () => ({}));
jest.mock("../../../../config/env", () => ({
  env: { STRIPE_SECRET_KEY: "sk_test_unit_test_key" },
}));

// A REAL signature round trip through the Stripe SDK: nothing about Stripe is faked, only the
// network is never touched. It proves the raw-body signature check does what the route relies on.
const SECRET = "whsec_unit_test_secret";

const thinEvent = {
  id: "evt_test_1",
  object: "v2.core.event",
  type: "v2.core.account[requirements].updated",
  livemode: false,
  created: "2026-11-24T10:00:00.000Z",
  related_object: {
    id: "acct_123",
    type: "v2.core.account",
    url: "/v2/core/accounts/acct_123",
  },
};

const sign = (payload: string, secret = SECRET) =>
  stripe.webhooks.generateTestHeaderString({ payload, secret });

describe("verifyNotification (real Stripe signature check)", () => {
  it("accepts a correctly signed event and returns what the webhook needs", () => {
    const payload = JSON.stringify(thinEvent);

    expect(verifyNotification(payload, sign(payload), SECRET)).toEqual({
      id: "evt_test_1",
      type: "v2.core.account[requirements].updated",
      relatedObjectId: "acct_123",
    });
  });

  it("rejects a body that was changed after it was signed", () => {
    const payload = JSON.stringify(thinEvent);
    const tampered = payload.replace("acct_123", "acct_999");

    expect(() => verifyNotification(tampered, sign(payload), SECRET)).toThrow();
  });

  it("rejects a signature made with another secret", () => {
    const payload = JSON.stringify(thinEvent);

    expect(() =>
      verifyNotification(payload, sign(payload, "whsec_someone_else"), SECRET),
    ).toThrow();
  });

  it("rejects a signature header that is garbage", () => {
    expect(() =>
      verifyNotification(JSON.stringify(thinEvent), "not-a-signature", SECRET),
    ).toThrow();
  });
});
