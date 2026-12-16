import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { OrganizerTopEventDto } from "@/src/features/dashboard";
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
// Which events rank first is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getTopEvents: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/top-events";

const event: OrganizerTopEventDto = {
  id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
  slug: "design-systems-engineering-day",
  title: "Design Systems Engineering Day",
  status: "published",
  startAt: "2026-12-20T04:30:00.000Z",
  endAt: "2026-12-20T12:30:00.000Z",
  timezone: "Asia/Kolkata",
  city: "Pune",
  ticketPrice: 150000,
  currency: "USD",
  capacity: 150,
  registered: 138,
  sessionCount: 9,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getTopEvents.mockResolvedValue([event]);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/top-events", () => {
  it("answers the organizer's top events", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [event] });
  });

  it("answers a draft with no venue and no capacity", async () => {
    const draft: OrganizerTopEventDto = {
      ...event,
      status: "draft",
      city: null,
      capacity: null,
      registered: 0,
    };
    service.getTopEvents.mockResolvedValue([draft]);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: [draft] });
  });

  it("answers an empty list for an organizer with no events", async () => {
    service.getTopEvents.mockResolvedValue([]);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: [] });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: the events are the login's own, the size is not the caller's", async () => {
    await call(GET, "GET", PATH, {
      query: {
        limit: "50",
        organizerId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      },
    });

    expect(service.getTopEvents).toHaveBeenCalledWith(users.organizer);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getTopEvents).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getTopEvents).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getTopEvents.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getTopEvents).not.toHaveBeenCalled();
  });
});
