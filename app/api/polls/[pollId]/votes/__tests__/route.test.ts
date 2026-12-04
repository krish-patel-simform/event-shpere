import { ConflictError, ForbiddenError } from "@/src/core/http";
import { pollService } from "@/src/features/polls/server";
import {
  body,
  call,
  resetRouteMocks,
  signInAs,
  users,
} from "../../../../__fixtures__/route-test";
import { DELETE, POST } from "../route";

jest.mock("@/src/features/polls/server", () => ({
  pollService: { castVote: jest.fn(), removeVote: jest.fn() },
}));
const service = jest.mocked(pollService);

const POLL_ID = "33333333-3333-4333-8333-333333333333";
const OPTION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PATH = `/api/polls/${POLL_ID}/votes`;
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
  options: [{ id: OPTION_ID, label: "A", sortOrder: 0 }],
  myVote: [OPTION_ID],
  results: null,
};

beforeEach(() => {
  resetRouteMocks();
  signInAs(users.user);
  service.castVote.mockResolvedValue(dto);
  service.removeVote.mockResolvedValue({ ...dto, myVote: [] });
});

describe("POST /api/polls/[pollId]/votes", () => {
  it("records the vote: 201 with the poll", async () => {
    const res = await call(POST, "POST", PATH, {
      params,
      body: { optionIds: [OPTION_ID] },
    });
    expect(res.status).toBe(201);
    expect(await body(res)).toEqual({ data: dto });
    expect(service.castVote).toHaveBeenCalledWith(
      POLL_ID,
      { optionIds: [OPTION_ID] },
      users.user,
    );
  });

  it("refuses a guest (401)", async () => {
    signInAs(null);
    const res = await call(POST, "POST", PATH, {
      params,
      body: { optionIds: [OPTION_ID] },
    });
    expect(res.status).toBe(401);
  });

  it("rejects a malformed poll id and body (400)", async () => {
    const badId = await call(POST, "POST", "/api/polls/x/votes", {
      params: { pollId: "x" },
      body: { optionIds: [OPTION_ID] },
    });
    expect(badId.status).toBe(400);

    const empty = await call(POST, "POST", PATH, {
      params,
      body: { optionIds: [] },
    });
    expect(empty.status).toBe(400);
    expect(service.castVote).not.toHaveBeenCalled();
  });

  it("maps the service's refusals: 403 not registered, 409 already voted", async () => {
    service.castVote.mockRejectedValueOnce(
      new ForbiddenError("Register", "REGISTRATION_REQUIRED"),
    );
    const forbidden = await call(POST, "POST", PATH, {
      params,
      body: { optionIds: [OPTION_ID] },
    });
    expect(forbidden.status).toBe(403);

    service.castVote.mockRejectedValueOnce(
      new ConflictError("ALREADY_VOTED", "You already voted"),
    );
    const conflict = await call(POST, "POST", PATH, {
      params,
      body: { optionIds: [OPTION_ID] },
    });
    expect(conflict.status).toBe(409);
  });
});

describe("DELETE /api/polls/[pollId]/votes", () => {
  it("takes the vote back: 200 with the poll", async () => {
    const res = await call(DELETE, "DELETE", PATH, { params });
    expect(res.status).toBe(200);
    expect(service.removeVote).toHaveBeenCalledWith(POLL_ID, users.user);
  });

  it("answers 409 when the poll is closed", async () => {
    service.removeVote.mockRejectedValueOnce(
      new ConflictError("POLL_NOT_OPEN", "closed"),
    );
    const res = await call(DELETE, "DELETE", PATH, { params });
    expect(res.status).toBe(409);
  });
});
