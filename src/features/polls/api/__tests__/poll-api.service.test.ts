import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  myPollsMetaSchema,
  myPollsResponseSchema,
  pollDetailDtoSchema,
} from "../../schemas/my-polls.schemas";
import {
  pollDtoSchema,
  pollListResponseSchema,
  type CreatePollRequest,
} from "../../schemas/poll.schemas";
import {
  pollOverviewMetaSchema,
  pollOverviewResponseSchema,
} from "../../schemas/polls-overview.schemas";
import { pollApiService } from "../poll-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

const sessionId = "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f";
const pollId = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";

beforeEach(() => jest.clearAllMocks());

describe("pollApiService", () => {
  it("listForSession reads the session's polls and parses the list schema", () => {
    pollApiService.listForSession(sessionId);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: `/sessions/${sessionId}/polls` },
      pollListResponseSchema,
    );
  });

  it("listMine reads the person's own polls with the query string and parses the page", () => {
    pollApiService.listMine({
      status: "closed",
      order: "oldest",
      page: 2,
      pageSize: 5,
    });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/me/polls",
        params: { status: "closed", order: "oldest", page: 2, pageSize: 5 },
      },
      myPollsResponseSchema,
      myPollsMetaSchema,
    );
  });

  it("listMine sends no query at all when none is given (the server defaults to live polls)", () => {
    pollApiService.listMine();

    expect(apiRequestPage).toHaveBeenCalledWith(
      { method: "GET", url: "/me/polls", params: {} },
      myPollsResponseSchema,
      myPollsMetaSchema,
    );
  });

  it("getOverview reads the polls overview with the query string and parses the page", () => {
    pollApiService.getOverview({
      status: "live",
      eventId: sessionId,
      organizerId: pollId,
      withPolls: "true",
      page: 2,
      pageSize: 5,
    });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/polls/overview",
        params: {
          status: "live",
          eventId: sessionId,
          organizerId: pollId,
          withPolls: "true",
          page: 2,
          pageSize: 5,
        },
      },
      pollOverviewResponseSchema,
      pollOverviewMetaSchema,
    );
  });

  it("getOverview sends no query at all when none is given", () => {
    pollApiService.getOverview();

    expect(apiRequestPage).toHaveBeenCalledWith(
      { method: "GET", url: "/polls/overview", params: {} },
      pollOverviewResponseSchema,
      pollOverviewMetaSchema,
    );
  });

  it("get reads one poll with its event and session", () => {
    pollApiService.get(pollId);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: `/polls/${pollId}` },
      pollDetailDtoSchema,
    );
  });

  it("castVote posts the chosen option ids under the poll and parses one poll", () => {
    pollApiService.castVote(pollId, ["o1", "o2"]);

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "POST",
        url: `/polls/${pollId}/votes`,
        data: { optionIds: ["o1", "o2"] },
      },
      pollDtoSchema,
    );
  });

  it("removeVote deletes the caller's vote and parses the poll as it is now", () => {
    pollApiService.removeVote(pollId);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "DELETE", url: `/polls/${pollId}/votes` },
      pollDtoSchema,
    );
  });

  it("create posts the body under the session and parses one poll", () => {
    const body: CreatePollRequest = {
      question: "Which editor do you use?",
      type: "single_choice",
      showResults: false,
      options: ["VS Code", "Vim"],
    };

    pollApiService.create(sessionId, body);

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "POST", url: `/sessions/${sessionId}/polls`, data: body },
      pollDtoSchema,
    );
  });

  it("update patches the poll with only the fields it is given", () => {
    pollApiService.update(pollId, { showResults: true });

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "PATCH", url: `/polls/${pollId}`, data: { showResults: true } },
      pollDtoSchema,
    );
  });

  it("open and close are posts to the poll's own addresses, with no body", () => {
    pollApiService.open(pollId);
    expect(apiRequest).toHaveBeenLastCalledWith(
      { method: "POST", url: `/polls/${pollId}/open` },
      pollDtoSchema,
    );

    pollApiService.open(pollId, null);
    expect(apiRequest).toHaveBeenLastCalledWith(
      { method: "POST", url: `/polls/${pollId}/open` },
      pollDtoSchema,
    );

    pollApiService.close(pollId);
    expect(apiRequest).toHaveBeenLastCalledWith(
      { method: "POST", url: `/polls/${pollId}/close` },
      pollDtoSchema,
    );
  });

  it("open sends the time the poll closes by itself when it is given one", () => {
    pollApiService.open(pollId, { closedAt: "2026-12-10T10:00:00.000Z" });

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "POST",
        url: `/polls/${pollId}/open`,
        data: { closedAt: "2026-12-10T10:00:00.000Z" },
      },
      pollDtoSchema,
    );
  });

  it("open sends only the length for a preset, never a time from this device", () => {
    pollApiService.open(pollId, { closesInMinutes: 5 });

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "POST",
        url: `/polls/${pollId}/open`,
        data: { closesInMinutes: 5 },
      },
      pollDtoSchema,
    );
  });

  it("remove deletes the poll and expects no body back (204)", () => {
    pollApiService.remove(pollId);

    expect(apiRequest).toHaveBeenCalledWith({
      method: "DELETE",
      url: `/polls/${pollId}`,
    });
  });
});
