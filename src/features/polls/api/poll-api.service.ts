// Calls to the polls API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. Every answer is parsed with the same schema the server responds
// with, so a shape the screen does not expect is an error here, not a blank on the screen.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  myPollsMetaSchema,
  myPollsResponseSchema,
  pollDetailDtoSchema,
  type ListMyPollsRequest,
  type MyPollEventGroupDto,
  type MyPollsMeta,
  type PollDetailDto,
} from "../schemas/my-polls.schemas";
import {
  pollOverviewMetaSchema,
  pollOverviewResponseSchema,
  type ListPollOverviewRequest,
  type OverviewEventDto,
  type PollOverviewMeta,
} from "../schemas/polls-overview.schemas";
import {
  pollDtoSchema,
  pollListResponseSchema,
  type CreatePollRequest,
  type PollClosing,
  type PollDto,
  type UpdatePollRequest,
} from "../schemas/poll.schemas";

const sessionPollsUrl = (sessionId: string) => `/sessions/${sessionId}/polls`;
const pollUrl = (pollId: string) => `/polls/${pollId}`;

export const pollApiService = {
  /**
   * Every poll of a session the caller may see. A manager (speaker of the session, organizer of
   * the event, admin) gets drafts and results; an attendee only open and closed polls, with
   * results when the poll shows them. 403 `REGISTRATION_REQUIRED` for someone with no seat in the
   * session, 404 for a session the caller may not reach.
   */
  listForSession(sessionId: string): Promise<PollDto[]> {
    return apiRequest(
      { method: "GET", url: sessionPollsUrl(sessionId) },
      pollListResponseSchema,
    );
  },

  /**
   * One page of the signed-in person's own polls: the open (default) or closed polls of the
   * sessions they hold a seat in, grouped event → sessions → polls and paged by EVENT. `meta`
   * carries the totals (events, sessions and polls in the status, across every page).
   */
  listMine(
    query: ListMyPollsRequest = {},
  ): Promise<{ items: MyPollEventGroupDto[]; meta: MyPollsMeta }> {
    return apiRequestPage(
      { method: "GET", url: "/me/polls", params: query },
      myPollsResponseSchema,
      myPollsMetaSchema,
    );
  },

  /**
   * One page of EVENTS with their sessions and the poll figures of each, for whoever manages polls
   * (the admin: every session, the organizer: their events', the speaker: their own). The server
   * picks the sessions from the caller's permission. `meta` carries the tab counts, the figures
   * of the top cards and the events for the Event select. 403 for someone who manages no polls.
   */
  getOverview(
    query: ListPollOverviewRequest = {},
  ): Promise<{ items: OverviewEventDto[]; meta: PollOverviewMeta }> {
    return apiRequestPage(
      { method: "GET", url: "/polls/overview", params: query },
      pollOverviewResponseSchema,
      pollOverviewMetaSchema,
    );
  },

  /**
   * One poll for its own page: the poll for this caller (their vote, the results they may see)
   * with the event and the session around it. 403 `REGISTRATION_REQUIRED` for someone with no
   * seat in the session, 404 for a poll that does not exist or is a draft to this caller.
   */
  get(pollId: string): Promise<PollDetailDto> {
    return apiRequest(
      { method: "GET", url: pollUrl(pollId) },
      pollDetailDtoSchema,
    );
  },

  /**
   * Votes in an open poll. One answer per person: 409 `ALREADY_VOTED` for a second one (take the
   * first back to change it), 409 `POLL_NOT_OPEN` once it closed. Answers with the poll as it is
   * now, without the event and session (the page already has those).
   */
  castVote(pollId: string, optionIds: string[]): Promise<PollDto> {
    return apiRequest(
      { method: "POST", url: `${pollUrl(pollId)}/votes`, data: { optionIds } },
      pollDtoSchema,
    );
  },

  /** Takes the caller's vote back, only while the poll is open (409 `NO_VOTE`, `POLL_NOT_OPEN`). */
  removeVote(pollId: string): Promise<PollDto> {
    return apiRequest(
      { method: "DELETE", url: `${pollUrl(pollId)}/votes` },
      pollDtoSchema,
    );
  },

  /** Adds a draft poll with its options. 409 `SESSION_CANCELLED` for a cancelled session. */
  create(sessionId: string, body: CreatePollRequest): Promise<PollDto> {
    return apiRequest(
      { method: "POST", url: sessionPollsUrl(sessionId), data: body },
      pollDtoSchema,
    );
  },

  /**
   * Edits a poll. A draft takes any field; an open poll takes `showResults` and nothing else (any
   * other field is a 409 `POLL_NOT_DRAFT`); a closed poll takes nothing.
   */
  update(pollId: string, body: UpdatePollRequest): Promise<PollDto> {
    return apiRequest(
      { method: "PATCH", url: pollUrl(pollId), data: body },
      pollDtoSchema,
    );
  },

  /**
   * draft → open. A session may have several open polls. `closing` makes the poll close by
   * itself: `{ closesInMinutes }` counts from the server clock, `{ closedAt }` is an exact ISO time
   * (after now, else 400). Leave it out and the poll stays open until someone closes it. Then
   * `closedAt` of the answer is that planned time.
   */
  open(pollId: string, closing?: PollClosing | null): Promise<PollDto> {
    return apiRequest(
      {
        method: "POST",
        url: `${pollUrl(pollId)}/open`,
        data: closing ?? undefined,
      },
      pollDtoSchema,
    );
  },

  /**
   * open → closed by hand: `closedAt` becomes now, replacing a planned time. 409 `POLL_NOT_OPEN`
   * when it is not open (a poll whose planned time has passed counts as closed).
   */
  close(pollId: string): Promise<PollDto> {
    return apiRequest(
      { method: "POST", url: `${pollUrl(pollId)}/close` },
      pollDtoSchema,
    );
  },

  /** Deletes a draft. An open or closed poll keeps its votes: 409 `POLL_NOT_DRAFT`. */
  remove(pollId: string): Promise<void> {
    return apiRequest({ method: "DELETE", url: pollUrl(pollId) });
  },
};
