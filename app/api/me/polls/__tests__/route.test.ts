import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ForbiddenError } from "@/src/core/http";
import type { MyPollEventGroupDto } from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";
import {
  body,
  call,
  rateLimited,
  resetRouteMocks,
  signInAs,
  userWith,
  users,
} from "../../../__fixtures__/route-test";
import { GET } from "../route";

// The cookie, session and rate limit mocks are in jest.route.setup.ts (loaded for every route test).
// Which polls, their order and the grouping are the service's and the repository's rules: here the
// service is faked.
jest.mock("@/src/features/polls/server", () => ({
  pollService: { listMyPolls: jest.fn() },
}));
const service = jest.mocked(pollService);

const PATH = "/api/me/polls";

const group: MyPollEventGroupDto = {
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "react-summit-2026",
    title: "React Summit 2026",
    startAt: "2026-12-12T03:30:00.000Z",
    endAt: "2026-12-13T12:30:00.000Z",
    timezone: "Asia/Kolkata",
    venue: { name: "GIFT City Convention Centre", city: "Gandhinagar" },
  },
  sessions: [
    {
      id: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
      title: "Server Components in practice",
      startAt: "2026-12-12T04:30:00.000Z",
      endAt: "2026-12-12T05:15:00.000Z",
      hallName: "Main Auditorium",
      speakers: ["Ananya Rao"],
      roomSize: 120,
      polls: [
        {
          id: "9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a23",
          sessionId: "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12",
          question: "Which rendering strategy do you use?",
          type: "single_choice",
          status: "open",
          showResults: false,
          openedAt: "2026-12-12T04:40:00.000Z",
          closedAt: null,
          createdAt: "2026-12-12T04:00:00.000Z",
          options: [
            {
              id: "0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b34",
              label: "SSR",
              sortOrder: 0,
            },
            {
              id: "1a2b3c4d-5e6f-4a7b-8c8d-9e0f1a2b3c45",
              label: "SSG",
              sortOrder: 1,
            },
          ],
          myVote: [],
          results: null,
        },
      ],
    },
  ],
};
const meta = {
  page: 1,
  pageSize: 5,
  total: 1,
  totalSessions: 1,
  totalPolls: 1,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.listMyPolls.mockResolvedValue({ items: [group], meta });
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/me/polls", () => {
  it("answers one page of events with their sessions and polls, and the paging meta", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: [group], meta });
  });

  it("keeps the answer out of every cache (it depends on who asks)", async () => {
    const res = await call(GET, "GET", PATH);

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("asks for the open polls, newest first, page 1 of 5 events, by default", async () => {
    await call(GET, "GET", PATH);

    expect(service.listMyPolls).toHaveBeenCalledWith(
      { status: "open", order: "newest", page: 1, pageSize: 5 },
      users.user,
    );
  });

  it("hands the service the parsed status, order and paging", async () => {
    await call(GET, "GET", PATH, {
      query: { status: "closed", order: "oldest", page: "3", pageSize: "20" },
    });

    expect(service.listMyPolls).toHaveBeenCalledWith(
      { status: "closed", order: "oldest", page: 3, pageSize: 20 },
      users.user,
    );
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(401);
    expect(service.listMyPolls).not.toHaveBeenCalled();
  });

  it("refuses a caller without POLL_VIEW (403) without asking the service", async () => {
    signInAs(userWith([]));

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
    expect(service.listMyPolls).not.toHaveBeenCalled();
  });

  it("passes on a 403 from the service", async () => {
    service.listMyPolls.mockRejectedValue(new ForbiddenError());

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(403);
  });

  it.each([
    ["page 0", { page: "0" }],
    ["a page size over 20", { pageSize: "21" }],
    ["a draft status (attendees never see drafts)", { status: "draft" }],
    ["an unknown order", { order: "random" }],
  ])("refuses %s (400) without asking the service", async (_name, query) => {
    const res = await call(GET, "GET", PATH, { query });

    expect(res.status).toBe(400);
    expect(service.listMyPolls).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH);

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.listMyPolls).not.toHaveBeenCalled();
  });
});
