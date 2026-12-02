import type { RevenueStripeSummaryDto } from "@/src/features/platform-revenue";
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
  revenueStripeService: { getSummary: jest.fn() },
}));
const service = jest.mocked(revenueStripeService);

const PATH = "/api/admin/revenue/stripe-summary";
const RANGE = "?from=2026-11-01&to=2026-11-30";

const summary: RevenueStripeSummaryDto = {
  stripe: "ok",
  figures: {
    paymentCount: 10,
    refundCount: 4,
    feesCollectedCents: 1_578,
    feesReturnedCents: 54,
    stripeCostCents: 1_319,
    netCents: 205,
  },
  asOf: "2026-12-02T09:56:05.878Z",
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getSummary.mockResolvedValue(summary);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/revenue/stripe-summary", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(401);
    expect(service.getSummary).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403",
    async (role) => {
      signInAs(users[role]);

      expect((await call(GET, "GET", PATH + RANGE)).status).toBe(403);
      expect(service.getSummary).not.toHaveBeenCalled();
    },
  );

  it("answers an admin Stripe's figures for the range, never cached", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH + RANGE);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: summary });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getSummary).toHaveBeenCalledWith({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  it.each(["unavailable", "too_large"] as const)(
    "answers 200 with no figures when Stripe is %s",
    async (stripe) => {
      signInAs(users.admin);
      const none: RevenueStripeSummaryDto = {
        ...summary,
        stripe,
        figures: null,
      };
      service.getSummary.mockResolvedValue(none);

      const res = await call(GET, "GET", PATH + RANGE);

      expect(res.status).toBe(200);
      expect(await body(res)).toEqual({ data: none });
    },
  );

  it.each([
    "",
    "?from=2026-11-30&to=2026-11-01",
    "?from=2025-01-01&to=2026-11-30",
  ])("answers 400 for the range %s", async (qs) => {
    signInAs(users.admin);

    expect((await call(GET, "GET", PATH + qs)).status).toBe(400);
    expect(service.getSummary).not.toHaveBeenCalled();
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(429);
    expect(service.getSummary).not.toHaveBeenCalled();
  });
});
