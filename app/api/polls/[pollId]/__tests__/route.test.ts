import { assertRateLimit } from "@/src/core/http/rate-limit";
import { ForbiddenError, NotFoundError } from "@/src/core/http";
import type { PollDetailDto } from "@/src/features/polls";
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
// Who may see which poll is the service's rule: here it is faked.
jest.mock("@/src/features/polls/server", () => ({
  pollService: { getPoll: jest.fn() },
}));
const service = jest.mocked(pollService);

const POLL_ID = "9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a23";
const SESSION_ID = "8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f12";
const PATH = `/api/polls/${POLL_ID}`;
const params = { pollId: POLL_ID };

const detail: PollDetailDto = {
  id: POLL_ID,
  sessionId: SESSION_ID,
  question: "Which rendering strategy do you use?",
  type: "single_choice",
  status: "open",
  showResults: true,
  openedAt: "2026-12-12T04:40:00.000Z",
  closedAt: null,
  createdAt: "2026-12-12T04:00:00.000Z",
  options: [
    { id: "0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b34", label: "SSR", sortOrder: 0 },
    { id: "1a2b3c4d-5e6f-4a7b-8c8d-9e0f1a2b3c45", label: "SSG", sortOrder: 1 },
  ],
  myVote: ["0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b34"],
  results: {
    voters: 10,
    options: [
      {
        optionId: "0f1a2b3c-4d5e-4f6a-9b7c-8d9e0f1a2b34",
        label: "SSR",
        votes: 6,
        percent: 60,
      },
      {
        optionId: "1a2b3c4d-5e6f-4a7b-8c8d-9e0f1a2b3c45",
        label: "SSG",
        votes: 4,
        percent: 40,
      },
    ],
  },
  event: {
    id: "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01",
    slug: "react-summit-2026",
    title: "React Summit 2026",
    startAt: "2026-12-12T03:30:00.000Z",
    endAt: "2026-12-13T12:30:00.000Z",
    timezone: "Asia/Kolkata",
    venue: { name: "GIFT City Convention Centre", city: "Gandhinagar" },
  },
  session: {
    id: SESSION_ID,
    title: "Server Components in practice",
    startAt: "2026-12-12T04:30:00.000Z",
    endAt: "2026-12-12T05:15:00.000Z",
    hallName: "Main Auditorium",
    speakers: ["Ananya Rao"],
    roomSize: 120,
  },
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.getPoll.mockResolvedValue(detail);
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/polls/[pollId]", () => {
  it("answers the poll for the caller with the event and the session around it", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: detail });
  });

  it("asks the service for that poll, as the caller", async () => {
    await call(GET, "GET", PATH, { params });

    expect(service.getPoll).toHaveBeenCalledWith(POLL_ID, users.user);
  });

  it("keeps the answer out of every cache (it holds the caller's own vote)", async () => {
    const res = await call(GET, "GET", PATH, { params });

    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("vary")).toBe("Cookie");
  });

  it("answers 404 for a poll that does not exist or is a draft to this caller", async () => {
    service.getPoll.mockRejectedValue(new NotFoundError("Poll not found"));

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(404);
  });

  it("answers 403 REGISTRATION_REQUIRED for someone with no seat in the session", async () => {
    service.getPoll.mockRejectedValue(
      new ForbiddenError(
        "Book a seat in this session to see its polls",
        "REGISTRATION_REQUIRED",
      ),
    );

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(403);
    expect((await body(res)).error?.code).toBe("REGISTRATION_REQUIRED");
  });

  it("refuses a guest (401) without asking the service", async () => {
    signInAs(null);

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.getPoll).not.toHaveBeenCalled();
  });

  it("refuses a caller without POLL_VIEW (403) without asking the service", async () => {
    signInAs(userWith([]));

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(403);
    expect(service.getPoll).not.toHaveBeenCalled();
  });

  it("refuses an id that is not an id (400) without asking the service", async () => {
    const res = await call(GET, "GET", "/api/polls/nope", {
      params: { pollId: "nope" },
    });

    expect(res.status).toBe(400);
    expect(service.getPoll).not.toHaveBeenCalled();
  });

  it("answers 429 when the rate limit refuses", async () => {
    rateLimited();

    const res = await call(GET, "GET", PATH, { params });

    expect(res.status).toBe(429);
    expect(assertRateLimit).toHaveBeenCalled();
    expect(service.getPoll).not.toHaveBeenCalled();
  });
});
