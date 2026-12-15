import { assertRateLimit } from "@/src/core/http/rate-limit";
import type { SpeakerTodoDto } from "@/src/features/dashboard";
import { speakerDashboardService } from "@/src/features/dashboard/server";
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
// Which to-dos exist is the service's rule: here the service is faked.
jest.mock("@/src/features/dashboard/server", () => ({
  speakerDashboardService: { getTodos: jest.fn() },
}));
const service = jest.mocked(speakerDashboardService);

const PATH = "/api/speaker/dashboard/todos";

const todos: SpeakerTodoDto[] = [
  { kind: "complete_profile" },
  {
    kind: "prepare_poll",
    sessionId: "22222222-2222-4222-8222-222222222222",
    sessionTitle: "Scaling Next.js Applications",
    startAt: "2026-12-20T04:30:00.000Z",
    timezone: "Asia/Kolkata",
  },
];

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.getTodos.mockResolvedValue(todos);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/speaker/dashboard/todos", () => {
  it("answers the open to-dos", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: todos });
  });

  it("answers an empty list when nothing is left to do", async () => {
    service.getTodos.mockResolvedValue([]);

    const res = await call(GET, "GET", PATH);

    expect(await body(res)).toEqual({ data: [] });
  });

  it("keeps the answer out of every cache", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service only the caller, never an id from the query", async () => {
    await call(GET, "GET", PATH, {
      query: { speakerId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
    });

    expect(service.getTodos).toHaveBeenCalledWith(users.speaker);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.getTodos).not.toHaveBeenCalled();
  });

  it.each([
    ["a user", users.user],
    ["an organizer", users.organizer],
    ["an admin", users.admin],
  ])("refuses %s (403) without asking the service", async (_name, user) => {
    signInAs(user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.getTodos).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getTodos).not.toHaveBeenCalled();
  });
});
