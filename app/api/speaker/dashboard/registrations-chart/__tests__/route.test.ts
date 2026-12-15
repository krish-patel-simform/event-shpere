import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { SpeakerRegistrationsChartDto } from "@/src/features/dashboard";
import { speakerDashboardService } from "@/src/features/dashboard/server";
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
// How the running total is built is the service's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  speakerDashboardService: { getRegistrationsChart: jest.fn() },
}));
const service = jest.mocked(speakerDashboardService);

const PATH = "/api/speaker/dashboard/registrations-chart";

const chart: SpeakerRegistrationsChartDto = {
  days: [
    { date: "2026-12-13", total: 630 },
    { date: "2026-12-14", total: 642 },
  ],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.getRegistrationsChart.mockResolvedValue(chart);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/speaker/dashboard/registrations-chart", () => {
  it("answers the running total per day", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: chart });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller, never an id from the query", async () => {
    await call(GET, "GET", PATH, {
      query: { speakerId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
    });

    expect(service.getRegistrationsChart).toHaveBeenCalledWith(users.speaker);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getRegistrationsChart).not.toHaveBeenCalled();
  });
});
