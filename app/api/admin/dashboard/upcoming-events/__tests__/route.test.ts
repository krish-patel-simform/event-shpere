import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { UpcomingEventDto } from "@/src/features/dashboard";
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
// Which events are "upcoming" and their order are the repository's rules: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  adminDashboardService: { listUpcomingEvents: jest.fn() },
}));
const service = jest.mocked(adminDashboardService);

const PATH = "/api/admin/dashboard/upcoming-events";

const event: UpcomingEventDto = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "design-systems-engineering-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: "2026-12-20T04:30:00.000Z",
  endAt: "2026-12-20T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  venue: { name: "Hyatt Regency", city: "Pune" },
  organizer: {
    id: "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d",
    name: "Kinetic Events",
  },
  capacity: 200,
  registered: 188,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.listUpcomingEvents.mockResolvedValue([event]);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/dashboard/upcoming-events", () => {
  it("answers the upcoming events", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [event] });
  });

  it("answers a draft with no venue and no capacity", async () => {
    const draft: UpcomingEventDto = {
      ...event,
      status: "draft",
      venue: null,
      capacity: null,
      registered: 0,
    };
    service.listUpcomingEvents.mockResolvedValue([draft]);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: [draft] });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: the list size is not the caller's to choose", async () => {
    await call(GET, "GET", PATH, { query: { limit: "50" } });

    expect(service.listUpcomingEvents).toHaveBeenCalledWith(users.admin);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listUpcomingEvents).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.listUpcomingEvents).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.listUpcomingEvents.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listUpcomingEvents).not.toHaveBeenCalled();
  });
});
