import { ConflictError, ValidationError } from "@/src/core/http";
import { pollService } from "@/src/features/polls/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { POST } from "../route";

jest.mock("@/src/features/polls/server", () => ({
  pollService: { openPoll: jest.fn() },
}));
const service = jest.mocked(pollService);

const POLL_ID = "33333333-3333-4333-8333-333333333333";
const PATH = `/api/polls/${POLL_ID}/open`;
const params = { pollId: POLL_ID };

const dto = {
  id: POLL_ID,
  sessionId: "11111111-1111-4111-8111-111111111111",
  question: "Favourite?",
  type: "single_choice" as const,
  status: "open" as const,
  showResults: false,
  openedAt: "2026-12-03T10:00:00.000Z",
  closedAt: null,
  createdAt: "2026-12-03T09:00:00.000Z",
  options: [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", label: "A", sortOrder: 0 },
  ],
  myVote: [],
  results: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.openPoll.mockResolvedValue(dto);
});

describe("POST /api/polls/[pollId]/open", () => {
  it("opens the poll when the request has no body at all", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: dto });
    expect(service.openPoll).toHaveBeenCalledWith(POLL_ID, {}, users.user);
  });

  it("passes on the time the poll closes by itself", async () => {
    const closedAt = "2026-12-03T10:30:00.000Z";

    const res = await call(POST, "POST", PATH, { params, body: { closedAt } });

    expect(res.status).toBe(200);
    expect(service.openPoll).toHaveBeenCalledWith(
      POLL_ID,
      { closedAt },
      users.user,
    );
  });

  it("passes on a length in minutes, which the service counts from its own clock", async () => {
    const res = await call(POST, "POST", PATH, {
      params,
      body: { closesInMinutes: 10 },
    });

    expect(res.status).toBe(200);
    expect(service.openPoll).toHaveBeenCalledWith(
      POLL_ID,
      { closesInMinutes: 10 },
      users.user,
    );
  });

  it("rejects a bad length, and a length together with a time (400)", async () => {
    for (const body of [
      { closesInMinutes: 0 },
      { closesInMinutes: -5 },
      { closesInMinutes: 2.5 },
      { closesInMinutes: "10" },
      { closesInMinutes: 24 * 60 + 1 },
      {
        closesInMinutes: 10,
        closedAt: "2026-12-03T10:30:00.000Z",
      },
    ]) {
      const res = await call(POST, "POST", PATH, { params, body });
      expect(res.status).toBe(400);
    }
    expect(service.openPoll).not.toHaveBeenCalled();
  });

  it("rejects a closing time that is not a date, and fields it does not know (400)", async () => {
    const notADate = await call(POST, "POST", PATH, {
      params,
      body: { closedAt: "tomorrow" },
    });
    expect(notADate.status).toBe(400);

    const unknown = await call(POST, "POST", PATH, {
      params,
      body: { status: "closed" },
    });
    expect(unknown.status).toBe(400);
    expect(service.openPoll).not.toHaveBeenCalled();
  });

  it("answers 400 when the service finds the closing time is not after now", async () => {
    service.openPoll.mockRejectedValueOnce(
      new ValidationError("Invalid request", {
        fieldErrors: { closedAt: ["Choose a closing time after now"] },
      }),
    );

    const res = await call(POST, "POST", PATH, {
      params,
      body: { closedAt: "2020-01-01T00:00:00.000Z" },
    });

    expect(res.status).toBe(400);
  });

  it("rejects a malformed poll id (400)", async () => {
    const res = await call(POST, "POST", "/api/polls/x/open", {
      params: { pollId: "x" },
    });

    expect(res.status).toBe(400);
    expect(service.openPoll).not.toHaveBeenCalled();
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.openPoll).not.toHaveBeenCalled();
  });

  it("maps a poll that is not a draft any more to 409", async () => {
    service.openPoll.mockRejectedValueOnce(
      new ConflictError("POLL_NOT_DRAFT", "Only a draft poll can be changed"),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(409);
  });
});
