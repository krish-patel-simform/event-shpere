import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { AdminKpisDto } from "@/src/features/dashboard";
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
// How each number is counted is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  adminDashboardService: { getKpis: jest.fn() },
}));
const service = jest.mocked(adminDashboardService);

const PATH = "/api/admin/dashboard/kpis";

const kpis: AdminKpisDto = {
  periodDays: 30,
  totalUsers: 4812,
  newUsers: 312,
  approvedOrganizers: 37,
  pendingOrganizers: 5,
  publishedEvents: 52,
  draftEvents: 14,
  registrations: 6940,
  registrationsChangePct: 11,
  suspendedUsers: 6,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.getKpis.mockResolvedValue(kpis);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/dashboard/kpis", () => {
  it("answers every KPI in one response", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: kpis });
  });

  it("answers a null change when there is no earlier period to compare with", async () => {
    const noBase = { ...kpis, registrationsChangePct: null };
    service.getKpis.mockResolvedValue(noBase);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: noBase });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the default period (30 days) and the caller when no query is sent", async () => {
    await call(GET, "GET", PATH);

    expect(service.getKpis).toHaveBeenCalledWith(
      { periodDays: 30 },
      users.admin,
    );
  });

  it.each([
    ["7", 7],
    ["30", 30],
    ["90", 90],
  ])("reads ?periodDays=%s as the number %d", async (text, days) => {
    await call(GET, "GET", PATH, { query: { periodDays: text } });

    expect(service.getKpis).toHaveBeenCalledWith(
      { periodDays: days },
      users.admin,
    );
  });

  it.each([
    ["a period that is not offered", { periodDays: "14" }],
    ["text", { periodDays: "week" }],
    ["zero", { periodDays: "0" }],
    ["a negative number", { periodDays: "-30" }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.getKpis).not.toHaveBeenCalled();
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
    ["an organizer", users.organizer],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getKpis).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getKpis.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getKpis).not.toHaveBeenCalled();
  });
});
