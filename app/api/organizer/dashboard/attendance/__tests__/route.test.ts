import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { AttendanceDto } from "@/src/features/dashboard";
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
// What counts as attended is the repository's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getAttendance: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/attendance";

const attendance: AttendanceDto = {
  from: "2026-12-01",
  to: "2026-12-14",
  events: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Design Systems Day",
      registered: 100,
      attended: 80,
    },
  ],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getAttendance.mockResolvedValue(attendance);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/attendance", () => {
  it("answers the events with registered and attended", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: attendance });
  });

  it("answers an empty list when no event started in the range", async () => {
    const none = { ...attendance, events: [] };
    service.getAttendance.mockResolvedValue(none);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: none });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the range and the caller, and nothing else", async () => {
    await call(GET, "GET", PATH, {
      query: { from: "2026-12-01", to: "2026-12-14", eventId: "not-used" },
    });

    expect(service.getAttendance).toHaveBeenCalledWith(
      { from: "2026-12-01", to: "2026-12-14" },
      users.organizer,
    );
  });

  it("answers 400 for a range that is not valid and asks the service nothing", async () => {
    const res = await call(GET, "GET", PATH, {
      query: { from: "2026-12-14", to: "2026-12-01" },
    });

    expect(res.status).toBe(400);
    expect(service.getAttendance).not.toHaveBeenCalled();
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getAttendance).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getAttendance).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getAttendance.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getAttendance).not.toHaveBeenCalled();
  });
});
