import { NotFoundError } from "@/src/core/http";
import type { PaymentStatusDto } from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/payments/server", () => ({
  paymentCheckoutService: { getMyPayment: jest.fn() },
}));
const service = jest.mocked(paymentCheckoutService);

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const PATH = `/api/me/payments/${PAYMENT_ID}`;
const params = { paymentId: PAYMENT_ID };

const pending: PaymentStatusDto = {
  id: PAYMENT_ID,
  status: "pending",
  expired: false,
  expiresAt: "2026-11-26T10:15:00.000Z",
  itemAmount: 150_000,
  platformFeeAmount: 5_000,
  totalAmount: 155_000,
  currency: "INR",
  failureMessage: "Your card has insufficient funds.",
  registrationStatus: "pending_payment",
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

describe("GET /api/me/payments/[paymentId]", () => {
  it("answers a guest 401", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.getMyPayment).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.getMyPayment).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)(
    "answers a %s their own payment, read from our database, never cached",
    async (role) => {
      signInAs(users[role]);
      service.getMyPayment.mockResolvedValue(pending);

      const res = await call(GET, "GET", PATH, { params });

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: pending });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.getMyPayment).toHaveBeenCalledWith(
        users[role],
        PAYMENT_ID,
      );
    },
  );

  it("answers 400 for an id that is not a uuid", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", "/api/me/payments/nope", {
      params: { paymentId: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.getMyPayment).not.toHaveBeenCalled();
  });

  it("answers 404 for someone else's payment, the same as an unknown id", async () => {
    signInAs(users.user);
    service.getMyPayment.mockRejectedValue(
      new NotFoundError("Payment not found"),
    );

    expect((await call(GET, "GET", PATH, { params })).status).toBe(404);
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.user);
    rateLimited();

    expect((await call(GET, "GET", PATH, { params })).status).toBe(429);
    expect(service.getMyPayment).not.toHaveBeenCalled();
  });
});
