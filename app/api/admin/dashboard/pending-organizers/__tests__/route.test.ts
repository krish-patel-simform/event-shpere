import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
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
// Which organizers wait, and in what order, is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  adminDashboardService: { listPendingOrganizers: jest.fn() },
}));
const service = jest.mocked(adminDashboardService);

const PATH = "/api/admin/dashboard/pending-organizers";

const organizer = {
  id: "6f1d2a40-1c1e-4b8e-9d55-2a8f0c3b7e01",
  organizerFirstName: "Ananya",
  organizerLastName: "Rao",
  email: "ananya.rao@example.com",
  emailVerified: true,
  organizationName: "Acme Events Pvt Ltd",
  organizationWebsite: "https://acme-events.example.com",
  appliedAt: "2026-10-20T09:15:00.000Z",
};
const meta = { page: 1 as const, pageSize: 5, total: 7 };

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.admin);
  service.listPendingOrganizers.mockResolvedValue({
    items: [organizer],
    meta,
  });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/admin/dashboard/pending-organizers", () => {
  it("answers the waiting organizers with the total of all who wait", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [organizer], meta });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller: the list size is not the caller's to choose", async () => {
    await call(GET, "GET", PATH, { query: { pageSize: "50" } });

    expect(service.listPendingOrganizers).toHaveBeenCalledWith(users.admin);
  });

  it("answers an empty list when nobody waits", async () => {
    service.listPendingOrganizers.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 5, total: 0 },
    });

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({
      data: [],
      meta: { page: 1, pageSize: 5, total: 0 },
    });
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listPendingOrganizers).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an organizer", users.organizer],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.listPendingOrganizers).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.listPendingOrganizers.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listPendingOrganizers).not.toHaveBeenCalled();
  });
});
