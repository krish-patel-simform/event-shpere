import { ConflictError, NotFoundError } from "@/src/core/http";
import type { PaymentIntentDto } from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../../__fixtures__/route-test";
import { POST } from "../route";

jest.mock("@/src/features/payments/server", () => ({
  paymentCheckoutService: { createOrReuseIntent: jest.fn() },
}));
const service = jest.mocked(paymentCheckoutService);

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const PATH = `/api/me/payments/${PAYMENT_ID}/intent`;
const params = { paymentId: PAYMENT_ID };

const intent: PaymentIntentDto = {
  paymentId: PAYMENT_ID,
  clientSecret: "pi_1_secret_abc",
  expiresAt: "2026-11-26T10:15:00.000Z",
  itemAmount: 150_000,
  platformFeeAmount: 5_000,
  totalAmount: 155_000,
  currency: "INR",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/payments/[paymentId]/intent", () => {
  it("answers a guest 401 and does not call Stripe", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.createOrReuseIntent).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)(
    "answers a %s 403: only attendees pay",
    async (role) => {
      signInAs(users[role]);

      const res = await call(POST, "POST", PATH, { params });

      expect(res.status).toBe(403);
      expect(service.createOrReuseIntent).not.toHaveBeenCalled();
    },
  );

  it.each(["user", "speaker"] as const)(
    "answers a %s the client secret, for the signed-in user only, and lets no cache keep it",
    async (role) => {
      signInAs(users[role]);
      service.createOrReuseIntent.mockResolvedValue(intent);

      const res = await call(POST, "POST", PATH, {
        params,
        // Nothing in the body can change who pays or how much.
        body: { amount: 1, userId: "someone-else", paymentId: "other" },
      });

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: intent });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.createOrReuseIntent).toHaveBeenCalledWith(
        users[role],
        PAYMENT_ID,
      );
    },
  );

  it("answers 400 for an id that is not a uuid, without calling the service", async () => {
    signInAs(users.user);

    const res = await call(POST, "POST", "/api/me/payments/123/intent", {
      params: { paymentId: "123" },
    });

    expect(res.status).toBe(400);
    expect(service.createOrReuseIntent).not.toHaveBeenCalled();
  });

  it("passes on the service's 404 and 409 answers", async () => {
    signInAs(users.user);

    service.createOrReuseIntent.mockRejectedValue(
      new NotFoundError("Payment not found"),
    );
    expect((await call(POST, "POST", PATH, { params })).status).toBe(404);

    service.createOrReuseIntent.mockRejectedValue(
      new ConflictError("HOLD_EXPIRED", "Your seat is no longer held"),
    );
    const res = await call(POST, "POST", PATH, { params });
    expect(res.status).toBe(409);
    expect(await body(res)).toMatchObject({ error: { code: "HOLD_EXPIRED" } });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.user);
    rateLimited();

    expect((await call(POST, "POST", PATH, { params })).status).toBe(429);
    expect(service.createOrReuseIntent).not.toHaveBeenCalled();
  });
});
