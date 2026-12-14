import { ConflictError } from "@/src/core/http";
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
  pollService: { closePoll: jest.fn() },
}));
const service = jest.mocked(pollService);

const POLL_ID = "33333333-3333-4333-8333-333333333333";
const PATH = `/api/polls/${POLL_ID}/close`;
const params = { pollId: POLL_ID };

const closed = {
  id: POLL_ID,
  sessionId: "11111111-1111-4111-8111-111111111111",
  question: "Favourite?",
  type: "single_choice" as const,
  status: "closed" as const,
  showResults: false,
  openedAt: "2026-12-03T10:00:00.000Z",
  closedAt: "2026-12-03T10:30:00.000Z",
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
  service.closePoll.mockResolvedValue(closed);
});

describe("POST /api/polls/[pollId]/close", () => {
  it("closes the poll: 200 with the poll as closed", async () => {
    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ data: closed });
    expect(service.closePoll).toHaveBeenCalledWith(POLL_ID, users.user);
  });

  it("answers 409 for a poll that is already closed", async () => {
    service.closePoll.mockRejectedValueOnce(
      new ConflictError("POLL_NOT_OPEN", "This poll is not open"),
    );

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(409);
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);

    const res = await call(POST, "POST", PATH, { params });

    expect(res.status).toBe(401);
    expect(service.closePoll).not.toHaveBeenCalled();
  });

  it("rejects a malformed poll id (400)", async () => {
    const res = await call(POST, "POST", "/api/polls/x/close", {
      params: { pollId: "x" },
    });

    expect(res.status).toBe(400);
    expect(service.closePoll).not.toHaveBeenCalled();
  });
});
