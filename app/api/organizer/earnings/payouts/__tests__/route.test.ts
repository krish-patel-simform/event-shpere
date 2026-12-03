import type {
  EarningsPayoutsMeta,
  PayoutRowDto,
} from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { ServiceUnavailableError } from "@/src/core/http/errors";
import { GET } from "../route";

jest.mock("@/src/features/earnings/server", () => ({
  earningsPayoutsService: { listPayouts: jest.fn() },
}));
const service = jest.mocked(earningsPayoutsService);

const PATH = "/api/organizer/earnings/payouts";

const row: PayoutRowDto = {
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
  failureMessage: null,
};
const meta: EarningsPayoutsMeta = {
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  previousCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  hasClosedAccounts: false,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listPayouts.mockResolvedValue({ items: [row], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/earnings/payouts", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH)).status).toBe(401);
    expect(service.listPayouts).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker"] as const)("answers a %s 403", async (role) => {
    signInAs(users[role]);

    expect((await call(GET, "GET", PATH)).status).toBe(403);
    expect(service.listPayouts).not.toHaveBeenCalled();
  });

  it("answers an organizer their own page, never cached, with the defaults filled in", async () => {
    signInAs(users.organizer);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [row], meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listPayouts).toHaveBeenCalledWith(users.organizer, {
      status: "all",
      period: "all_time",
      pageSize: 10,
    });
  });

  it("passes the filters, the page size and the `after` cursor it was asked for", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?status=failed&period=90_days&pageSize=25&after=po_1Ui8aTC9BiGAPoUm8POdXMsH`,
    );

    expect(service.listPayouts).toHaveBeenCalledWith(users.organizer, {
      status: "failed",
      period: "90_days",
      pageSize: 25,
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    });
  });

  it("passes a `before` cursor too", async () => {
    signInAs(users.organizer);

    await call(GET, "GET", `${PATH}?before=po_1Ui8aTC9BiGAPoUm8POdXMsH`);

    expect(service.listPayouts).toHaveBeenCalledWith(
      users.organizer,
      expect.objectContaining({ before: "po_1Ui8aTC9BiGAPoUm8POdXMsH" }),
    );
  });

  it("never reads an organizer or account id from the request", async () => {
    signInAs(users.organizer);

    await call(
      GET,
      "GET",
      `${PATH}?organizerId=00000000-0000-4000-8000-000000000000&account=acct_other`,
    );

    expect(service.listPayouts).toHaveBeenCalledWith(users.organizer, {
      status: "all",
      period: "all_time",
      pageSize: 10,
    });
  });

  it.each([
    "status=refunded",
    "period=custom",
    "pageSize=30",
    "after=not-a-cursor",
    "before=txn_123456789",
    "after=po_1Ui8aTC9BiGAPoUm8POdXMsH&before=po_1Ui8aTC9BiGAPoUm8POdXMsA",
  ])("answers 400 for %s", async (qs) => {
    signInAs(users.organizer);

    expect((await call(GET, "GET", `${PATH}?${qs}`)).status).toBe(400);
    expect(service.listPayouts).not.toHaveBeenCalled();
  });

  it("answers 503 when Stripe did not answer, with no half list", async () => {
    signInAs(users.organizer);
    service.listPayouts.mockRejectedValue(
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
    expect(service.listPayouts).not.toHaveBeenCalled();
  });
});
