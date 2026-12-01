import { NotFoundError } from "@/src/core/http";
import type { ReceiptDto } from "@/src/features/payment-history";
import { paymentHistoryService } from "@/src/features/payment-history/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/payment-history/server", () => ({
  paymentHistoryService: { getMyReceipt: jest.fn() },
}));
const service = jest.mocked(paymentHistoryService);

const ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const PATH = `/api/me/receipts/${ID}`;
const params = { id: ID };

const receipt: ReceiptDto = {
  kind: "payment",
  id: ID,
  status: "paid",
  paidAt: "2026-11-10T12:52:00.000Z",
  billedToName: "Rahul Sharma",
  billedToEmail: "rahul.sharma@example.com",
  card: { brand: "visa", last4: "4242" },
  organizerName: "Cloud Native Community",
  title: "Cloud Native Day Bengaluru",
  itemKind: "event_ticket",
  eventTitle: null,
  priceAmount: 99_900,
  feeAmount: 5_000,
  totalAmount: 104_900,
  refunds: [],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/receipts/[id]", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH, { params })).status).toBe(401);
    expect(service.getMyReceipt).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH, { params })).status).toBe(403);
    expect(service.getMyReceipt).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)(
    "answers a %s their own receipt, never cached",
    async (role) => {
      signInAs(users[role]);
      service.getMyReceipt.mockResolvedValue(receipt);

      const res = await call(GET, "GET", PATH, { params });

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: receipt });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.getMyReceipt).toHaveBeenCalledWith(users[role], ID);
    },
  );

  it("answers a receipt with no card line when Stripe could not be asked", async () => {
    signInAs(users.user);
    service.getMyReceipt.mockResolvedValue({ ...receipt, card: null });

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: { ...receipt, card: null } });
  });

  it("answers 400 for an id that is not a uuid", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", "/api/me/receipts/nope", {
      params: { id: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.getMyReceipt).not.toHaveBeenCalled();
  });

  it("answers 404 for someone else's receipt, the same as an unknown id", async () => {
    signInAs(users.user);
    service.getMyReceipt.mockRejectedValue(
      new NotFoundError("Receipt not found"),
    );

    expect((await call(GET, "GET", PATH, { params })).status).toBe(404);
  });

  it("never lets a Stripe id leave", async () => {
    signInAs(users.user);
    service.getMyReceipt.mockResolvedValue(receipt);

    const text = JSON.stringify(
      await body(await call(GET, "GET", PATH, { params })),
    );

    expect(text).not.toMatch(/\b(pi|re|ch|cus|acct)_/);
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.user);
    rateLimited();

    expect((await call(GET, "GET", PATH, { params })).status).toBe(429);
    expect(service.getMyReceipt).not.toHaveBeenCalled();
  });
});
