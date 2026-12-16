import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { AttendeeKpisDto } from "@/src/features/dashboard";
import { attendeeDashboardService } from "@/src/features/dashboard/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// How each number is counted is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  attendeeDashboardService: { getKpis: jest.fn() },
}));
const service = jest.mocked(attendeeDashboardService);

const PATH = "/api/me/dashboard/kpis";

const kpis: AttendeeKpisDto = {
  upcomingEvents: 2,
  sessionsBooked: 5,
  pollsVoted: 7,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.getKpis.mockResolvedValue(kpis);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/dashboard/kpis", () => {
  it("answers every KPI in one response", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: kpis });
  });

  it("also serves a speaker, who holds tickets too", async () => {
    signInAs(users.speaker);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(service.getKpis).toHaveBeenCalledWith(users.speaker);
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: whose numbers these are comes from the login, not a query", async () => {
    await call(GET, "GET", PATH, {
      query: { userId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
    });

    expect(service.getKpis).toHaveBeenCalledWith(users.user);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getKpis).not.toHaveBeenCalled();
  });

  it.each([
    ["an organizer", users.organizer],
    ["an admin", users.admin],
    ["a user without the permission", userWith(["PROFILE_VIEW"])],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getKpis).not.toHaveBeenCalled();
  });

  it("refuses an answer that breaks the contract instead of sending it", async () => {
    service.getKpis.mockResolvedValue({ ...kpis, pollsVoted: -1 });

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(500);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getKpis).not.toHaveBeenCalled();
  });
});
