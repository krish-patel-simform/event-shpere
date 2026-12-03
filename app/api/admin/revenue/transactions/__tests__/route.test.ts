import type {
  RevenueLedgerLineDto,
  RevenueTransactionsMeta,
} from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

jest.mock("@/src/features/platform-revenue/server", () => ({
  revenueStripeService: { listTransactions: jest.fn() },
}));
const service = jest.mocked(revenueStripeService);

const PATH = "/api/admin/revenue/transactions";
const RANGE = "?from=2026-11-01&to=2026-11-30";

const row: RevenueLedgerLineDto = {
  id: "txn_3AAAAAA1",
  type: "charge",
  amountCents: 10_000,
  stripeCostCents: 59,
  netCents: 9_941,
  status: "available",
  availableOn: "2026-11-30T10:27:46.000Z",
  createdAt: "2026-11-30T10:27:46.000Z",
};
const meta: RevenueTransactionsMeta = {
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "txn_3AAAAAA1",
  previousCursor: "txn_3AAAAAA1",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listTransactions.mockResolvedValue({ items: [row], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/revenue/transactions", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(401);
    expect(service.listTransactions).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      expect((await call(GET, "GET", PATH + RANGE)).status).toBe(403);
      expect(service.listTransactions).not.toHaveBeenCalled();
    },
  );

  it("answers an admin one page of Stripe's ledger, never cached, with the defaults filled in", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH + RANGE);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [row], meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listTransactions).toHaveBeenCalledWith({
      from: "2026-11-01",
      to: "2026-11-30",
      pageSize: 10,
      type: "all",
    });
  });

  it("passes the type, the page size and the cursor it was asked for", async () => {
    signInAs(users.admin);

    await call(
      GET,
      "GET",
      `${PATH}${RANGE}&type=application_fee&pageSize=25&after=txn_3AAAAAA1`,
    );

    expect(service.listTransactions).toHaveBeenCalledWith({
      from: "2026-11-01",
      to: "2026-11-30",
      pageSize: 25,
      type: "application_fee",
      after: "txn_3AAAAAA1",
    });
  });

  it("passes a `before` cursor too", async () => {
    signInAs(users.admin);

    await call(GET, "GET", `${PATH}${RANGE}&before=txn_3AAAAAA1`);

    expect(service.listTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ before: "txn_3AAAAAA1" }),
    );
  });

  it.each([
    "&type=chargeback",
    "&pageSize=30",
    "&after=not-a-cursor",
    "&before=ch_3AAAAAA1",
    "&after=txn_3AAAAAA1&before=txn_3BBBBBB2",
  ])("answers 400 for %s", async (qs) => {
    signInAs(users.admin);

    expect((await call(GET, "GET", PATH + RANGE + qs)).status).toBe(400);
    expect(service.listTransactions).not.toHaveBeenCalled();
  });

  it("answers 400 when the range is missing", async () => {
    signInAs(users.admin);

    expect((await call(GET, "GET", PATH)).status).toBe(400);
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(429);
  });
});
