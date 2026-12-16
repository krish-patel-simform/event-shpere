import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { OrganizerRegistrationsChartDto } from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";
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
// The grouping by day and the 14-day windows are the service's and the repository's rules: here the
// service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getRegistrationsChart: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/registrations-chart";

const chart: OrganizerRegistrationsChartDto = {
  days: [
    { date: "2026-12-13", count: 118 },
    { date: "2026-12-14", count: 0 },
  ],
  changePct: 18,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getRegistrationsChart.mockResolvedValue(chart);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/registrations-chart", () => {
  it("answers the days and the change against the period before", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: chart });
  });

  it("answers a null change when there is nothing to compare with", async () => {
    const noBase = { ...chart, changePct: null };
    service.getRegistrationsChart.mockResolvedValue(noBase);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: noBase });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller", async () => {
    await call(GET, "GET", PATH, { query: { days: "365" } });

    expect(service.getRegistrationsChart).toHaveBeenCalledWith(users.organizer);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getRegistrationsChart.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });
});
