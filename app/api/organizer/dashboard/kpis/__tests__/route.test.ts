import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { OrganizerKpisDto } from "@/src/features/dashboard";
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
// How each number is counted is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getKpis: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/kpis";

const kpis: OrganizerKpisDto = {
  publishedEvents: 2,
  draftEvents: 1,
  completedEvents: 1,
  registrations: 1284,
  registrationsThisWeek: 96,
  seatsFilledPct: 68,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getKpis.mockResolvedValue(kpis);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/kpis", () => {
  it("answers every KPI in one response", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: kpis });
  });

  it("answers a null seats-filled share when no event has a seat limit", async () => {
    const noLimit = { ...kpis, seatsFilledPct: null };
    service.getKpis.mockResolvedValue(noLimit);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: noLimit });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: whose numbers these are comes from the login, not a query", async () => {
    await call(GET, "GET", PATH, {
      query: { organizerId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
    });

    expect(service.getKpis).toHaveBeenCalledWith(users.organizer);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getKpis).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getKpis).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service (an organizer who is not approved)", async () => {
    service.getKpis.mockRejectedValue(
      new ForbiddenError(
        "Your organizer account is waiting for admin approval",
        "ORGANIZER_NOT_VERIFIED",
      ),
    );

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(await body(res)).toMatchObject({
      error: { code: "ORGANIZER_NOT_VERIFIED" },
    });
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getKpis).not.toHaveBeenCalled();
  });
});
