import { ServiceUnavailableError, ValidationError } from "@/src/core/http";
import { paymentWebhookService } from "@/src/features/payments/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
} from "../../../__fixtures__/route-test";
import { POST } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// The webhook's rules have their own tests: faked here.
jest.mock("@/src/features/payments/server", () => ({
  paymentWebhookService: { handle: jest.fn() },
}));
const service = jest.mocked(paymentWebhookService);

const PATH = "/api/webhooks/stripe-payment";
// `call` sends a JSON body with JSON.stringify, so the exact text the route reads is this one.
const EVENT = { id: "evt_1", type: "payment_intent.succeeded" };
const RAW = JSON.stringify(EVENT);

const deliver = (headers: Record<string, string> = {}) =>
  call(POST, "POST", PATH, {
    headers: { "stripe-signature": "t=1,v1=abc", ...headers },
    body: EVENT,
  });

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.handle.mockResolvedValue("processed");
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/webhooks/stripe-payment", () => {
  it("answers 200 to a valid delivery, without a session, handing over the raw body", async () => {
    const res = await deliver();

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { received: true } });
    expect(service.handle).toHaveBeenCalledWith(RAW, "t=1,v1=abc");
  });

  it.each(["duplicate", "ignored", "refunded"] as const)(
    "answers 200 for a %s delivery: Stripe must not resend it",
    async (outcome) => {
      service.handle.mockResolvedValue(outcome);

      expect((await deliver()).status).toBe(200);
    },
  );

  it("answers 400 without a signature header and handles nothing", async () => {
    const res = await call(POST, "POST", PATH, { body: EVENT });

    expect(res.status).toBe(400);
    expect(service.handle).not.toHaveBeenCalled();
  });

  it("answers 400 when the signature is wrong", async () => {
    service.handle.mockRejectedValue(
      new ValidationError("Invalid webhook signature"),
    );

    expect((await deliver({ "stripe-signature": "t=1,v1=bad" })).status).toBe(
      400,
    );
  });

  it("answers 503 when the database or Stripe fails, so Stripe sends the event again", async () => {
    service.handle.mockRejectedValue(
      new ServiceUnavailableError("STRIPE_UNAVAILABLE", "Try again"),
    );

    expect((await deliver()).status).toBe(503);
  });

  it("answers a non-2xx, so Stripe retries, when something unexpected breaks (a failed refund)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    service.handle.mockRejectedValue(new Error("refund failed"));

    const res = await deliver();

    expect(res.status).toBeGreaterThanOrEqual(500);
  });

  it("answers 503 when the signing secret is not configured", async () => {
    service.handle.mockRejectedValue(
      new ServiceUnavailableError("WEBHOOK_NOT_CONFIGURED", "Not configured"),
    );

    const res = await deliver();

    expect(res.status).toBe(503);
    expect((await body(res)).error?.code).toBe("WEBHOOK_NOT_CONFIGURED");
  });

  it("is not refused for a missing Origin: Stripe is a server, not a browser", async () => {
    expect((await deliver()).status).toBe(200);
  });
});
