import type {
  OverviewEvent,
  OverviewFilters,
  OverviewPollCounts,
  OverviewSession,
  OverviewSessionFilter,
} from "../types/polls-overview.types";

// What the overview pages work out from the events they are given: the figures of one event's
// card, the sessions running now, the filters and the words of a session row. All
// pure, so none of it needs a screen to be tested.

export const DEFAULT_OVERVIEW_FILTERS: OverviewFilters = {
  status: "all",
  eventId: "all",
  organizerId: "all",
};

export const OVERVIEW_STATUS_TABS: readonly {
  key: OverviewSessionFilter;
  label: string;
}[] = [
  { key: "all", label: "All sessions" },
  { key: "live", label: "Live now" },
  { key: "upcoming", label: "Upcoming" },
  { key: "closed", label: "Closed" },
];

export const pollCount = (counts: OverviewPollCounts): number =>
  counts.open + counts.closed + counts.draft;

export type OverviewTotals = {
  /** Sessions that have at least one poll. */
  sessionsWithPolls: number;
  sessions: number;
  polls: number;
  openPolls: number;
  /** Sessions that have a poll open right now. */
  sessionsWithOpenPoll: number;
  /** Events with an open poll right now. */
  eventsWithOpenPoll: number;
  votes: number;
  /** Average reach of the sessions that have one, rounded; null when none has. */
  averageReach: number | null;
  liveSessions: number;
  events: number;
  eventsUsingPolls: number;
  organizers: number;
};

export function overviewTotals(
  events: readonly OverviewEvent[],
): OverviewTotals {
  const sessions = events.flatMap((event) => event.sessions);
  const reaches = sessions.flatMap((session) =>
    session.reach === null ? [] : [session.reach],
  );
  const hasPolls = (session: OverviewSession) => pollCount(session.polls) > 0;
  const organizerIds = new Set(
    events.flatMap((event) => (event.organizer ? [event.organizer.id] : [])),
  );

  return {
    sessionsWithPolls: sessions.filter(hasPolls).length,
    sessions: sessions.length,
    polls: sessions.reduce((sum, s) => sum + pollCount(s.polls), 0),
    openPolls: sessions.reduce((sum, s) => sum + s.polls.open, 0),
    sessionsWithOpenPoll: sessions.filter((s) => s.polls.open > 0).length,
    eventsWithOpenPoll: events.filter((event) =>
      event.sessions.some((s) => s.polls.open > 0),
    ).length,
    votes: sessions.reduce((sum, s) => sum + (s.votes ?? 0), 0),
    averageReach:
      reaches.length === 0
        ? null
        : Math.round(reaches.reduce((sum, r) => sum + r, 0) / reaches.length),
    liveSessions: sessions.filter((s) => s.status === "live").length,
    events: events.length,
    eventsUsingPolls: events.filter((event) => event.sessions.some(hasPolls))
      .length,
    organizers: organizerIds.size,
  };
}

/** The sessions running right now, with their event, for the "Live now" strip. */
export function liveNow(
  events: readonly OverviewEvent[],
): { event: OverviewEvent; session: OverviewSession }[] {
  return events.flatMap((event) =>
    event.sessions
      .filter((session) => session.status === "live")
      .map((session) => ({ event, session })),
  );
}

// Which events and sessions the page lists (the status tab, the event, the organizer) and how many
// each tab holds are decided by the API, in SQL; the page only keeps the choices.

export function hasActiveOverviewFilters(filters: OverviewFilters): boolean {
  return (
    filters.status !== "all" ||
    filters.eventId !== "all" ||
    filters.organizerId !== "all"
  );
}

/** "1 poll", "5 polls". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "No polls yet", "1 poll" or "5 polls". */
export function pollsHeadline(counts: OverviewPollCounts): string {
  const total = pollCount(counts);
  return total === 0 ? "No polls yet" : plural(total, "poll");
}

/** "1 open · 2 closed · 2 draft": only the kinds there are, or null when there are no polls. */
export function pollsBreakdown(counts: OverviewPollCounts): string | null {
  const parts = [
    counts.open > 0 ? `${counts.open} open` : null,
    counts.closed > 0 ? `${counts.closed} closed` : null,
    counts.draft > 0 ? `${counts.draft} draft` : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(" · ");
}
