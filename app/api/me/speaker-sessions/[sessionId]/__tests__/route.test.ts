import { assertRateLimit } from "@/src/core/http/rate-limit";
import { NotFoundError } from "@/src/core/http";
import type { MySessionDetailDto } from "@/src/features/sessions";
import { mySessionService } from "@/src/features/sessions/server";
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
// Whose session it is, the seat figures and the trend are the service's rules: here it is faked.
jest.mock("@/src/features/sessions/server", () => ({
  mySessionService: { getMySession: jest.fn() },
}));
const service = jest.mocked(mySessionService);

const SESSION_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12";
const PATH = `/api/me/speaker-sessions/${SESSION_ID}`;
const params = { sessionId: SESSION_ID };

const detail: MySessionDetailDto = {
  id: SESSION_ID,
  title: "Server Components in practice",
  type: "talk",
  mode: "hybrid",
  status: "scheduled",
  startAt: "2026-12-12T04:30:00.000Z",
  endAt: "2026-12-12T05:15:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
  price: 0,
  hallName: "Main Auditorium",
  registrations: { registered: 40, capacity: 120 },
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "react-summit-2026",
    title: "React Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
  onlineUrl: "https://meet.example.com/abc",
  speakers: [
    { name: "Ananya Rao", role: "speaker", isYou: true },
    { name: "Karan Iyer", role: "moderator", isYou: false },
  ],
  attended: null,
  registrationTrend: [
    { date: "2026-12-11", count: 4 },
    { date: "2026-12-12", count: 0 },
  ],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.getMySession.mockResolvedValue(detail);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/speaker-sessions/[sessionId]", () => {
  it("answers the speaker's own session with its speakers, seats and trend", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: detail });
  });

  it("asks the service for that session, as the caller", async () => {
    await call(GET, "GET", PATH, { params });

    expect(service.getMySession).toHaveBeenCalledWith(
      SESSION_ID,
      users.speaker,
    );
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("answers 404 for a session that is not theirs, and says nothing more", async () => {
    service.getMySession.mockRejectedValue(
      new NotFoundError("Session not found"),
    );

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.getMySession).not.toHaveBeenCalled();
  });

  it("refuses someone who is not a speaker (403) without asking the service", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.getMySession).not.toHaveBeenCalled();
  });

  it("refuses an id that is not an id (400) without asking the service", async () => {
    const res = await call(GET, "GET", "/api/me/speaker-sessions/nope", {
      params: { sessionId: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.getMySession).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getMySession).not.toHaveBeenCalled();
  });
});
