import { NotFoundError, ServiceUnavailableError } from "@/src/core/http";
import type { PaymentStatusDto } from "@/src/features/payments";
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
  paymentCheckoutService: { syncMyPayment: jest.fn() },
}));
const service = jest.mocked(paymentCheckoutService);

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const PATH = `/api/me/payments/${PAYMENT_ID}/sync`;
const params = { paymentId: PAYMENT_ID };

const paid: PaymentStatusDto = {
  id: PAYMENT_ID,
  status: "succeeded",
  expired: false,
  expiresAt: "2026-11-26T10:15:00.000Z",
  itemAmount: 150_000,
  platformFeeAmount: 5_000,
  totalAmount: 155_000,
  currency: "INR",
  failureMessage: null,
  registrationStatus: "registered",
  refundedAmount: 0,
  kind: "event_ticket",
  event: {
    id: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
    slug: "fintech-forum",
    title: "Fintech Forum",
  },
  session: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/me/payments/[paymentId]/sync", () => {
  it("answers a guest 401 and asks Stripe nothing", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.syncMyPayment).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.syncMyPayment).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)(
    "lets a %s sync their own payment and answers it, never cached",
    async (role) => {
      signInAs(users[role]);
      service.syncMyPayment.mockResolvedValue(paid);

      const res = await call(POST, "POST", PATH, { params });

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: paid });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.syncMyPayment).toHaveBeenCalledWith(
        users[role],
        PAYMENT_ID,
      );
    },
  );

  it("takes nothing from the request body: the payment is the URL's and the user the session's", async () => {
    signInAs(users.user);
    service.syncMyPayment.mockResolvedValue(paid);

    await call(POST, "POST", PATH, {
      params,
      body: { status: "succeeded", paymentId: "another", userId: "someone" },
    });

    expect(service.syncMyPayment).toHaveBeenCalledWith(users.user, PAYMENT_ID);
  });

  it("answers 400 for an id that is not a uuid", async () => {
    signInAs(users.user);

    const res = await call(POST, "POST", "/api/me/payments/abc/sync", {
      params: { paymentId: "abc" },
    });

    expect(res.status).toBe(400);
    expect(service.syncMyPayment).not.toHaveBeenCalled();
  });

  it("passes on 404 for someone else's payment", async () => {
    signInAs(users.user);
    service.syncMyPayment.mockRejectedValue(
      new NotFoundError("Payment not found"),
    );

    expect((await call(POST, "POST", PATH, { params })).status).toBe(404);
  });

  it("passes on 503 when Stripe or the database is down, so the page can try again", async () => {
    signInAs(users.user);
    service.syncMyPayment.mockRejectedValue(
      new ServiceUnavailableError("PAYMENT_SYNC_FAILED", "Try again"),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(503);
    expect(await body(res)).toMatchObject({
      error: { code: "PAYMENT_SYNC_FAILED" },
    });
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.user);
    rateLimited();

    expect((await call(POST, "POST", PATH, { params })).status).toBe(429);
    expect(service.syncMyPayment).not.toHaveBeenCalled();
  });
});
