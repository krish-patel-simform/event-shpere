import { ForbiddenError } from "@/src/core/http";
import { assertRateLimit } from "@/src/core/http/rate-limit";
import { pollOverviewService } from "@/src/features/polls/server";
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
// Which sessions each role sees is the service's and the repository's rule: here the service is
// faked, and this file checks the ROUTE's own decisions.
jest.mock("@/src/features/polls/server", () => ({
  pollOverviewService: { listOverview: jest.fn() },
}));
const service = jest.mocked(pollOverviewService);

const PATH = "/api/polls/overview";
const EVENT_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const ORGANIZER_ID = "9a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c01";

const meta = {
  page: 1,
  pageSize: 5,
  total: 0,
  counts: { all: 0, live: 0, upcoming: 0, closed: 0 },
  totals: {
    events: 0,
    eventsUsingPolls: 0,
    eventsWithOpenPoll: 0,
    organizers: 0,
    sessions: 0,
    sessionsWithPolls: 0,
    sessionsWithOpenPoll: 0,
    liveSessions: 0,
    polls: 0,
    openPolls: 0,
    votes: 0,
    averageReach: null,
  },
  events: [],
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.organizer);
  service.listOverview.mockResolvedValue({ items: [], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/polls/overview", () => {
  it("answers one page of events with the paging meta, tab counts, totals and event choices", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [], meta });
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it.each([
    ["an organizer", users.organizer],
    ["an admin", users.admin],
    ["a speaker", users.speaker],
  ])(
    "lets %s in and hands the service the caller, so the service picks the sessions",
    async (_name, user) => {
      signInAs(user);

      const res = await call(GET, "GET", PATH);

      expect(res.status).toBe(200);
      expect(service.listOverview).toHaveBeenCalledWith(
        { status: "all", page: 1, pageSize: 5 },
        user,
      );
    },
  );

  it("hands the service the parsed query: the status, event, organizer, withPolls and paging", async () => {
    await call(GET, "GET", PATH, {
      query: {
        status: "live",
        eventId: EVENT_ID,
        organizerId: ORGANIZER_ID,
        withPolls: "true",
        page: "3",
        pageSize: "20",
      },
    });

    expect(service.listOverview).toHaveBeenCalledWith(
      {
        status: "live",
        eventId: EVENT_ID,
        organizerId: ORGANIZER_ID,
        withPolls: true,
        page: 3,
        pageSize: 20,
      },
      users.organizer,
    );
  });

  it("reads withPolls=false as false, not as true", async () => {
    await call(GET, "GET", PATH, { query: { withPolls: "false" } });

    expect(service.listOverview).toHaveBeenCalledWith(
      expect.objectContaining({ withPolls: false }),
      users.organizer,
    );
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listOverview).not.toHaveBeenCalled();
  });

  it("passes on the service's 403 for someone who manages no polls", async () => {
    signInAs(users.user);
    service.listOverview.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it.each([
    ["page 0", { page: "0" }],
    ["a page size over 20", { pageSize: "21" }],
    ["an unknown status", { status: "tomorrow" }],
    ["the old ended tab", { status: "ended" }],
    ["an event id that is not an id", { eventId: "summit" }],
    ["an organizer id that is not an id", { organizerId: "kinetic" }],
    ["a withPolls that is not true or false", { withPolls: "maybe" }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.listOverview).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listOverview).not.toHaveBeenCalled();
  });
});
