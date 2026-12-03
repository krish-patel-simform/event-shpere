import { ServiceUnavailableError } from "@/src/core/http/errors";
import type {
  PlatformPayoutDto,
  RevenuePayoutsMeta,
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
  revenueStripeService: { listPayouts: jest.fn() },
}));
const service = jest.mocked(revenueStripeService);

const PATH = "/api/admin/revenue/payouts";
const RANGE = "?from=2026-11-01&to=2026-12-03";

const row: PlatformPayoutDto = {
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid",
};
const meta: RevenuePayoutsMeta = {
  pageSize: 10,
  hasNext: true,
  hasPrevious: false,
  nextCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  previousCursor: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.listPayouts.mockResolvedValue({ items: [row], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/revenue/payouts", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(401);
    expect(service.listPayouts).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      expect((await call(GET, "GET", PATH + RANGE)).status).toBe(403);
      expect(service.listPayouts).not.toHaveBeenCalled();
    },
  );

  it("answers an admin one page, never cached, with the defaults filled in", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH + RANGE);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [row], meta });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.listPayouts).toHaveBeenCalledWith({
      status: "all",
      from: "2026-11-01",
      to: "2026-12-03",
      pageSize: 10,
    });
  });

  it("passes the status, the page size and the `after` cursor it was asked for", async () => {
    signInAs(users.admin);

    await call(
      GET,
      "GET",
      `${PATH}${RANGE}&status=in_transit&pageSize=25&after=po_1Ui8aTC9BiGAPoUm8POdXMsH`,
    );

    expect(service.listPayouts).toHaveBeenCalledWith({
      status: "in_transit",
      from: "2026-11-01",
      to: "2026-12-03",
      pageSize: 25,
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    });
  });

  it("passes a `before` cursor too", async () => {
    signInAs(users.admin);

    await call(
      GET,
      "GET",
      `${PATH}${RANGE}&before=po_1Ui8aTC9BiGAPoUm8POdXMsH`,
    );

    expect(service.listPayouts).toHaveBeenCalledWith(
      expect.objectContaining({ before: "po_1Ui8aTC9BiGAPoUm8POdXMsH" }),
    );
  });

  it.each([
    "&status=exploded",
    "&pageSize=5",
    "&after=not-a-cursor",
    "&before=txn_1Ui8aTC9BiGAPoUm8",
    "&after=po_1Ui8aTC9BiGAPoUm8POdXMsH&before=po_2Ui8aTC9BiGAPoUm8POdXMsH",
  ])("answers 400 for %s", async (qs) => {
    signInAs(users.admin);

    expect((await call(GET, "GET", PATH + RANGE + qs)).status).toBe(400);
    expect(service.listPayouts).not.toHaveBeenCalled();
  });

  it("answers 503 when Stripe did not answer, with no half list", async () => {
    signInAs(users.admin);
    service.listPayouts.mockRejectedValue(
      new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available",
      ),
    );

    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(503);
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(429);
  });
});
