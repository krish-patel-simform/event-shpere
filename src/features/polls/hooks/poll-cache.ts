import type { QueryClient } from "@tanstack/react-query";
import type { PollDetailDto } from "../schemas/my-polls.schemas";
import type { PollDto } from "../schemas/poll.schemas";

/** React Query keys of the polls feature, so a cache entry is named in one place. */
export const pollQueryKeys = {
  all: ["polls"] as const,
  /** Every poll of one session the signed-in person may see (also written by the live stream). */
  list: (sessionId: string) => ["polls", "list", sessionId] as const,
  /**
   * The attendee's own polls in one status and order (every loaded page lives in this one entry).
   * The status and the order are in the key, so another tab is another query: it shows its
   * skeleton, never the rows of the previous one.
   */
  mine: (status: string, order: string) =>
    ["polls", "mine", status, order] as const,
  /**
   * The polls overview of the organizer, the admin or the speaker (every loaded page lives in one
   * entry). The status tab, the event and the organizer are in the key, so a new choice is a new
   * query: it shows its skeleton, never the rows of the previous one. Under `all`, so a change to
   * any poll refreshes it.
   */
  overview: (filters: object) => ["polls", "overview", filters] as const,
  /** One poll with its event and session: the attendee's poll page (also written by the stream and by a vote). */
  detail: (pollId: string) => ["polls", "detail", pollId] as const,
};

/**
 * Lays a fresher copy of a poll (what a vote, or the live stream, answers with) over the poll's
 * page entry, keeping the event and session around it. Nothing happens when the page has not
 * loaded that poll: there is nothing to update, and a half-filled entry must never be created.
 */
export function layPollOnDetail(queryClient: QueryClient, poll: PollDto) {
  queryClient.setQueryData<PollDetailDto>(
    pollQueryKeys.detail(poll.id),
    (current) => current && { ...current, ...poll },
  );
}

/**
 * After a poll was created, edited, opened, closed or deleted: every polls list reloads the next
 * time it is used (the session's Polls tab now, the overviews and the attendee's list as they are
 * wired). An open page shows its skeleton while it loads, never the old rows.
 */
export function invalidatePolls(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: pollQueryKeys.all });
}
