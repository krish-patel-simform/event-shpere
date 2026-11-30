import { createSetupIntent } from "../stripe-payment-method.gateway";
import { stripe } from "../stripe.client";

jest.mock("server-only", () => ({}));
jest.mock("../stripe.client", () => ({
  stripe: { setupIntents: { create: jest.fn() } },
}));

const create = stripe.setupIntents.create as unknown as jest.Mock;

describe("createSetupIntent", () => {
  it("is on_session and cards only, so a saved card is never charged by itself", async () => {
    create.mockResolvedValue({ client_secret: "seti_secret" });

    await expect(createSetupIntent("cus_1")).resolves.toBe("seti_secret");

    const params = create.mock.calls[0][0];
    expect(params).toMatchObject({
      customer: "cus_1",
      usage: "on_session",
      allowed_payment_method_types: ["card"],
    });
    expect(JSON.stringify(params)).not.toContain("off_session");
  });

  it("throws when Stripe answers without a client secret", async () => {
    create.mockResolvedValue({ client_secret: null });

    await expect(createSetupIntent("cus_1")).rejects.toThrow();
  });
});
