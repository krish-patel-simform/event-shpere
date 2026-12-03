import type {
  PaymentHistoryLineDto,
  PaymentHistoryMeta,
} from "@/src/features/payment-history";
import { paymentHistoryService } from "@/src/features/payment-history/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/payment-history/server", () => ({
  paymentHistoryService: { listMyHistory: jest.fn() },
}));
const service = jest.mocked(paymentHistoryService);

const PATH = "/api/me/payment-history";

const line: PaymentHistoryLineDto = {
  id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
  kind: "payment",
  occurredAt: "2026-11-10T12:52:00.000Z",
  title: "Cloud Native Day Bengaluru",
  itemKind: "event_ticket",
  eventTitle: null,
  status: "succeeded",
  amount: 104_900,
  priceAmount: 99_900,
  feeAmount: 5_000,
  refundReason: null,
  refundedAmount: 0,
  refundedAt: null,
  pendingRefundAmount: null,
  failureReason: null,
};

const meta: PaymentHistoryMeta = {
  page: 1,
  pageSize: 10,
  total: 1,
  summary: {
    paidAmount: 104_900,
    paymentCount: 1,
    refundedAmount: 0,
    refundCount: 0,
    refundInProgressAmount: 0,
    refundInProgressCount: 0,
    failedAttemptCount: 0,
  },
  waiting: [],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listMyHistory.mockResolvedValue({ items: [line], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/payment-history", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.listMyHistory).not.toHaveBeenCalled();
  });

  it.each(["organizer", "admin"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listMyHistory).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)(
    "answers a %s their own page, never cached, with the defaults filled in",
    async (role) => {
      signInAs(users[role]);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: [line], meta });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(service.listMyHistory).toHaveBeenCalledWith(users[role], {
        page: 1,
        pageSize: 10,
        activity: "all",
        status: "all",
        item: "all",
        period: "12_months",
      });
    },
  );

  it("passes the filters of the query to the service", async () => {
    signInAs(users.user);

    await call(
      GET,
      "GET",
      `${PATH}?page=2&pageSize=25&search=hack&activity=refunds&status=failed&item=session_seat&period=custom&from=2026-11-01&to=2026-11-30`,
    );

    expect(service.listMyHistory).toHaveBeenCalledWith(users.user, {
      page: 2,
      pageSize: 25,
      search: "hack",
      activity: "refunds",
      status: "failed",
      item: "session_seat",
      period: "custom",
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  it.each([
    "page=0",
    "pageSize=7",
    "pageSize=500",
    "status=nope",
    "period=forever",
    "period=custom&from=2026-11-30&to=2026-11-01",
    "from=not-a-date",
  ])("answers 400 for %s", async (query) => {
    signInAs(users.user);

    expect((await call(GET, "GET", `${PATH}?${query}`)).status).toBe(400);
    expect(service.listMyHistory).not.toHaveBeenCalled();
  });

  it("never lets a Stripe or user id leave", async () => {
    signInAs(users.user);

    const text = JSON.stringify(await body(await call(GET, "GET", PATH)));

    expect(text).not.toMatch(/\b(pi|re|ch|cus|acct)_/);
    expect(text).not.toContain("userId");
  });

  it("answers 429 when the rate limit refuses", async () => {
    signInAs(users.user);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
    expect(service.listMyHistory).not.toHaveBeenCalled();
  });
});
