import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ForbiddenError } from "@/src/core/http";
import type { ScheduleItemDto } from "@/src/features/sessions";
import { speakerScheduleService } from "@/src/features/sessions/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Which sessions a day holds is the repository's rule: here the service is faked.
jest.mock("@/src/features/sessions/server", () => ({
  speakerScheduleService: { getDay: jest.fn() },
}));
const service = jest.mocked(speakerScheduleService);

const PATH = "/api/me/speaker-schedule";
const EVENT_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";

const item: ScheduleItemDto = {
  id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
  title: "Server Components in practice",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-12T04:30:00.000Z",
  endAt: "2026-12-12T05:15:00.000Z",
  hallName: "Main Auditorium",
  isMine: true,
  speakers: [
    { name: "Ananya Rao", isYou: true },
    { name: "Vikram Mehta", isYou: false },
  ],
  registrations: { registered: 40, capacity: 120 },
  event: {
    id: EVENT_ID,
    slug: "react-summit-2026",
    title: "React Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.getDay.mockResolvedValue([item]);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/speaker-schedule", () => {
  it("answers the day's sessions", async () => {
    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [item] });
  });

  it("answers an empty list for a day with no sessions", async () => {
    service.getDay.mockResolvedValue([]);

    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-13" },
    });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [] });
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the day, the default scope and the caller", async () => {
    await call(GET, "GET", PATH, { query: { date: "2026-12-12" } });

    expect(service.getDay).toHaveBeenCalledWith(
      { date: "2026-12-12", scope: "mine" },
      users.speaker,
    );
  });

  it("hands the service the programme scope when asked", async () => {
    await call(GET, "GET", PATH, {
      query: { date: "2026-12-12", scope: "programme" },
    });

    expect(service.getDay).toHaveBeenCalledWith(
      { date: "2026-12-12", scope: "programme" },
      users.speaker,
    );
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.status).toBe(401);
    expect(service.getDay).not.toHaveBeenCalled();
  });

  it("refuses someone who is not a speaker (403) without asking the service", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.status).toBe(403);
    expect(service.getDay).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.getDay.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.status).toBe(403);
  });

  it.each([
    ["no date", {}],
    ["a date that is not a day", { date: "tomorrow" }],
    ["a day that does not exist", { date: "2026-02-31" }],
    ["a date with a time", { date: "2026-12-12T10:00:00Z" }],
    ["an unknown scope", { date: "2026-12-12", scope: "everyone" }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.getDay).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH, {
      query: { date: "2026-12-12" },
    });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getDay).not.toHaveBeenCalled();
  });
});
