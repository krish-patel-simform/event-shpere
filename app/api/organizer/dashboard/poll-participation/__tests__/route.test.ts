import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { PollParticipationDto } from "@/src/features/dashboard";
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
// The slices and the "Other polls" rule are the service's: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  organizerDashboardService: { getPollParticipation: jest.fn() },
}));
const service = jest.mocked(organizerDashboardService);

const PATH = "/api/organizer/dashboard/poll-participation";

const participation: PollParticipationDto = {
  from: "2026-12-01",
  to: "2026-12-14",
  slices: [
    { label: "Which track next?", voters: 40 },
    { label: "Other polls", voters: 10 },
  ],
  totalParticipations: 50,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.getPollParticipation.mockResolvedValue(participation);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/organizer/dashboard/poll-participation", () => {
  it("answers the slices and the total", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: participation });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the range and the caller, and nothing else", async () => {
    await call(GET, "GET", PATH, {
      query: { from: "2026-12-01", to: "2026-12-14", pollId: "not-used" },
    });

    expect(service.getPollParticipation).toHaveBeenCalledWith(
      { from: "2026-12-01", to: "2026-12-14" },
      users.organizer,
    );
  });

  it("answers 400 for a range that is not valid and asks the service nothing", async () => {
    const res = await call(GET, "GET", PATH, { query: { to: "2026-12-14" } });

    expect(res.status).toBe(400);
    expect(service.getPollParticipation).not.toHaveBeenCalled();
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getPollParticipation).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["a speaker", users.speaker],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getPollParticipation).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getPollParticipation.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getPollParticipation).not.toHaveBeenCalled();
  });
});
