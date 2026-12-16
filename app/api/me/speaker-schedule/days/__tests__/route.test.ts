import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ForbiddenError } from "@/src/core/http";
import { speakerScheduleService } from "@/src/features/sessions/server";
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
// Which days have sessions is the repository's rule: here the service is faked.
jest.mock("@/src/features/sessions/server", () => ({
  speakerScheduleService: { listDays: jest.fn() },
}));
const service = jest.mocked(speakerScheduleService);

const PATH = "/api/me/speaker-schedule/days";
const days = [
  { date: "2026-12-11", count: 1 },
  { date: "2026-12-12", count: 3 },
];

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.listDays.mockResolvedValue(days);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/speaker-schedule/days", () => {
  it("answers the days that have sessions, with their counts", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: days });
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the default scope and the caller", async () => {
    await call(GET, "GET", PATH);

    expect(service.listDays).toHaveBeenCalledWith(
      { scope: "mine" },
      users.speaker,
    );
  });

  it("hands the service the programme scope when asked", async () => {
    await call(GET, "GET", PATH, { query: { scope: "programme" } });

    expect(service.listDays).toHaveBeenCalledWith(
      { scope: "programme" },
      users.speaker,
    );
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listDays).not.toHaveBeenCalled();
  });

  it("refuses someone who is not a speaker (403) without asking the service", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.listDays).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.listDays.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it("refuses an unknown scope (400) without asking the service", async () => {
    const res = await call(GET, "GET", PATH, { query: { scope: "all" } });

    expect(res.status).toBe(400);
    expect(service.listDays).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listDays).not.toHaveBeenCalled();
  });
});
