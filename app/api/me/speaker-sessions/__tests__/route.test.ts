import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ForbiddenError } from "@/src/core/http";
import type { MySessionDto } from "@/src/features/sessions";
import { mySessionService } from "@/src/features/sessions/server";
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
// Which sessions, their order and the filters are the repository's rules: here the service is faked.
jest.mock("@/src/features/sessions/server", () => ({
  mySessionService: { listMySessions: jest.fn() },
}));
const service = jest.mocked(mySessionService);

const PATH = "/api/me/speaker-sessions";
const EVENT_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";

const session: MySessionDto = {
  id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
  title: "Server Components in practice",
  type: "talk",
  mode: "in_person",
  status: "scheduled",
  startAt: "2026-12-12T04:30:00.000Z",
  endAt: "2026-12-12T05:15:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
  price: 0,
  hallName: "Main Auditorium",
  registrations: { registered: 40, capacity: 120 },
  event: {
    id: EVENT_ID,
    slug: "react-summit-2026",
    title: "React Summit 2026",
    timezone: "Asia/Kolkata",
    status: "published",
  },
};
const meta = {
  page: 1,
  pageSize: 10,
  total: 1,
  counts: { all: 1, scheduled: 1, draft: 0, cancelled: 0, past: 0 },
  events: [{ id: EVENT_ID, title: "React Summit 2026" }],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.speaker);
  service.listMySessions.mockResolvedValue({ items: [session], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/speaker-sessions", () => {
  it("answers one page of the speaker's sessions with the paging meta, tab counts and events", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [session], meta });
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("hands the service the defaults when no query is sent, and the caller", async () => {
    await call(GET, "GET", PATH);

    expect(service.listMySessions).toHaveBeenCalledWith(
      { status: "all", sort: "date", page: 1, pageSize: 10 },
      users.speaker,
    );
  });

  it("hands the service the parsed query: the tab, a trimmed search, event, format, sort and paging", async () => {
    await call(GET, "GET", PATH, {
      query: {
        status: "past",
        search: "  next ",
        eventId: EVENT_ID,
        type: "workshop",
        sort: "registrations",
        page: "3",
        pageSize: "50",
      },
    });

    expect(service.listMySessions).toHaveBeenCalledWith(
      {
        status: "past",
        search: "next",
        eventId: EVENT_ID,
        type: "workshop",
        sort: "registrations",
        page: 3,
        pageSize: 50,
      },
      users.speaker,
    );
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listMySessions).not.toHaveBeenCalled();
  });

  it("refuses someone who is not a speaker (403) without asking the service", async () => {
    signInAs(users.user);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.listMySessions).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.listMySessions.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it.each([
    ["page 0", { page: "0" }],
    ["a page size over 50", { pageSize: "51" }],
    ["an unknown tab", { status: "under_review" }],
    ["an unknown sort", { sort: "random" }],
    ["an unknown format", { type: "lightning" }],
    ["an event id that is not an id", { eventId: "summit" }],
    ["a search over 100 characters", { search: "x".repeat(101) }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.listMySessions).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listMySessions).not.toHaveBeenCalled();
  });
});
