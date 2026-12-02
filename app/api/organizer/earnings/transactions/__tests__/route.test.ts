import type {
  EarningsLedgerLineDto,
  EarningsTransactionsMeta,
} from "@/src/features/earnings";
import { earningsTransactionsService } from "@/src/features/earnings/server";
import { ServiceUnavailableError } from "@/src/core/http/errors";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsTransactionsService: { listTransactions: jest.fn() },
}));
const service = jest.mocked(earningsTransactionsService);

const PATH = "/api/organizer/earnings/transactions";

const row: EarningsLedgerLineDto = {
  id: "txn_1Payment01",
  type: "payment",
  amountCents: 1_000,
  platformFeeCents: 100,
  netCents: 900,
  status: "pending",
  availableOn: "2026-12-04T00:00:00.000Z",
  createdAt: "2026-11-30T10:27:46.000Z",
};
const meta: EarningsTransactionsMeta = {
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "txn_1Payment01",
  previousCursor: "txn_1Payment01",
  hasClosedAccounts: false,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listTransactions.mockResolvedValue({ items: [row], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/transactions", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.listTransactions).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listTransactions).not.toHaveBeenCalled();
  });

  it("answers an organizer their own page of Stripe's ledger, never cached, with the defaults filled in", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [row], meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listTransactions).toHaveBeenCalledWith(users.organizer, {
      period: "all_time",
      type: "all",
      pageSize: 10,
    });
  });

  it("passes the period, the type, the page size and the cursor it was asked for", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?period=90_days&type=payout&pageSize=25&after=txn_1Payment01`,
    );

    expect(service.listTransactions).toHaveBeenCalledWith(users.organizer, {
      period: "90_days",
      type: "payout",
      pageSize: 25,
      after: "txn_1Payment01",
    });
  });

  it("passes a `before` cursor too", async () => {
    signInAs(users.organizer);

    await call(GET, "GET", `${PATH}?before=txn_1Payment01`);

    expect(service.listTransactions).toHaveBeenCalledWith(
      users.organizer,
      expect.objectContaining({ before: "txn_1Payment01" }),
    );
  });

  it("never reads an organizer or account id from the request", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?organizerId=00000000-0000-4000-8000-000000000000&account=acct_other`,
    );

    expect(service.listTransactions).toHaveBeenCalledWith(users.organizer, {
      period: "all_time",
      type: "all",
      pageSize: 10,
    });
  });

  it.each([
    "?type=chargeback",
    "?type=refund",
    "?period=forever",
    "?pageSize=30",
    "?after=not-a-cursor",
    "?before=po_123456789",
    "?after=txn_1Payment01&before=txn_1Refund002",
  ])("answers 400 for %s", async (qs) => {
    signInAs(users.organizer);

    expect((await call(GET, "GET", PATH + qs)).status).toBe(400);
    expect(service.listTransactions).not.toHaveBeenCalled();
  });

  it("answers 503 when Stripe does not answer", async () => {
    signInAs(users.organizer);
    service.listTransactions.mockRejectedValue(
      new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available",
      ),
    );

    expect((await call(GET, "GET", PATH)).status).toBe(503);
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.organizer);
    rateLimited();

    expect((await call(GET, "GET", PATH)).status).toBe(429);
  });
});
