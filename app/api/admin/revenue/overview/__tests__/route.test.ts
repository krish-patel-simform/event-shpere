import type { RevenueOverviewDto } from "@/src/features/platform-revenue";
import { revenueService } from "@/src/features/platform-revenue/server";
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
  revenueService: { getOverview: jest.fn() },
}));
const service = jest.mocked(revenueService);

const PATH = "/api/admin/revenue/overview";
const RANGE = "?from=2026-11-01&to=2026-11-30";

const overview: RevenueOverviewDto = {
  fee: { currentCents: 500, scheduled: null },
  breakdown: { paymentCount: 3, refundCount: 0 },
  feeChange: null,
  volumeCents: 31_500,
  days: [{ date: "2026-11-30", count: 3, feesCents: 1_500 }],
  groupBy: "day",
  topOrganizers: [],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(null);
  service.getOverview.mockResolvedValue(overview);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/revenue/overview", () => {
  it("answers a guest 401", async () => {
    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(401);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it.each(["user", "speaker", "organizer"] as const)(
    "answers a %s 403: platform revenue is for admins",
    async (role) => {
      signInAs(users[role]);

      expect((await call(GET, "GET", PATH + RANGE)).status).toBe(403);
      expect(service.getOverview).not.toHaveBeenCalled();
    },
  );

  it("answers an admin, never cached, and hands the range to the service", async () => {
    signInAs(users.admin);

    const res = await call(GET, "GET", PATH + RANGE);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: overview });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(service.getOverview).toHaveBeenCalledWith({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  it.each([
    "",
    "?from=2026-11-01",
    "?from=2026-11-30&to=2026-11-01",
    "?from=2025-01-01&to=2026-12-31",
    "?from=yesterday&to=today",
  ])("answers 400 for %j, before any data is read", async (qs) => {
    signInAs(users.admin);

    expect((await call(GET, "GET", PATH + qs)).status).toBe(400);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it("answers 429 when the caller reads too often", async () => {
    signInAs(users.admin);
    rateLimited();

    expect((await call(GET, "GET", PATH + RANGE)).status).toBe(429);
    expect(service.getOverview).not.toHaveBeenCalled();
  });
});
