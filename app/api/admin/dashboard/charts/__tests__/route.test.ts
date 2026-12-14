import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { AdminChartsDto } from "@/src/features/dashboard";
import { adminDashboardService } from "@/src/features/dashboard/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// How the numbers are counted is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  adminDashboardService: { getCharts: jest.fn() },
}));
const service = jest.mocked(adminDashboardService);

const PATH = "/api/admin/dashboard/charts";

const charts: AdminChartsDto = {
  weeklySignups: [
    { weekStart: "2026-12-07", attendees: 83, organizerApplications: 1 },
    { weekStart: "2026-12-14", attendees: 96, organizerApplications: 0 },
  ],
  eventsByStatus: { published: 52, draft: 14, completed: 31, cancelled: 6 },
  accountsByRole: { user: 4701, speaker: 70, organizer: 37, admin: 4 },
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.getCharts.mockResolvedValue(charts);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/dashboard/charts", () => {
  it("answers the sign-ups chart and both breakdowns in one response", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: charts });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller", async () => {
    await call(GET, "GET", PATH, { query: { weeks: "52" } });

    expect(service.getCharts).toHaveBeenCalledWith(users.admin);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getCharts).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getCharts).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getCharts.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getCharts).not.toHaveBeenCalled();
  });
});
