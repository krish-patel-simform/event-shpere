import { zonedParts } from "@/src/core/format/format-zoned";
import type { PollDto } from "../schemas/poll.schemas";

// What the session "Polls" tab works out from the list of PollDtos the API sent: the status
// filters and their counts, the order, and the words of a row. The rules themselves (one open poll
// per session, only drafts are deleted, an open poll only changes `showResults`, a closed poll
// changes nothing) are the server's; `editScope` only lets the screen offer what the API would
// accept, so a button is not shown just to be answered with a 409.

export type SessionPollFilter = "all" | PollDto["status"];

export const SESSION_POLL_FILTERS: readonly {
  key: SessionPollFilter;
  label: string;
}[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "draft", label: "Draft" },
  { key: "closed", label: "Closed" },
];

export function countByStatus(
  polls: readonly PollDto[],
): Record<SessionPollFilter, number> {
  return {
    all: polls.length,
    open: polls.filter((poll) => poll.status === "open").length,
    draft: polls.filter((poll) => poll.status === "draft").length,
    closed: polls.filter((poll) => poll.status === "closed").length,
  };
}

const STATUS_ORDER: Record<PollDto["status"], number> = {
  open: 0,
  draft: 1,
  closed: 2,
};

/** The open poll first, then drafts, then closed ones (newest first inside each group). */
export function sortPolls(polls: readonly PollDto[]): PollDto[] {
  return [...polls].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

export function filterPolls(
  polls: readonly PollDto[],
  filter: SessionPollFilter,
): PollDto[] {
  const shown =
    filter === "all" ? polls : polls.filter((poll) => poll.status === filter);
  return sortPolls(shown);
}

/** "10:12": the time of a moment on the clock of `timeZone`. */
export function clockOf(iso: string, timeZone: string): string {
  const { hour, minute } = zonedParts(iso, timeZone);
  return `${hour}:${minute}`;
}

/**
 * "Opened 10:12", "Opened 10:12 · closes 10:30", "Opened 10:03 · closed 10:07" or "Not opened
 * yet". `closedAt` means two things: on an open poll it is the planned closing time, on a closed
 * one the real one, so the words follow the status.
 */
export function pollTimeline(poll: PollDto, timeZone: string): string {
  if (!poll.openedAt) return "Not opened yet";
  const opened = `Opened ${clockOf(poll.openedAt, timeZone)}`;
  if (!poll.closedAt) return opened;
  const closing = clockOf(poll.closedAt, timeZone);
  return poll.status === "closed"
    ? `${opened} · closed ${closing}`
    : `${opened} · closes ${closing}`;
}

/** Share of the room that voted, 0 to 100, or null when the room size is not known. */
export function participation(
  voters: number,
  roomSize: number | undefined,
): number | null {
  if (!roomSize || roomSize <= 0) return null;
  return Math.min(100, Math.round((voters / roomSize) * 100));
}

/** The option with the most votes, for the "Most picked" line of a closed poll. */
export function mostPicked(
  poll: PollDto,
): { label: string; percent: number; votes: number } | null {
  const rows = poll.results?.options ?? [];
  if (rows.length === 0 || (poll.results?.voters ?? 0) === 0) return null;
  const top = rows.reduce((best, row) => (row.votes > best.votes ? row : best));
  return { label: top.label, percent: top.percent, votes: top.votes };
}

/** What can still change: a draft everything, an open poll only `showResults`, a closed poll nothing. */
export type PollEditScope = "all" | "show-results" | "none";

export function editScope(poll: PollDto): PollEditScope {
  if (poll.status === "draft") return "all";
  return poll.status === "open" ? "show-results" : "none";
}
