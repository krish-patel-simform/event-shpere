import { dataDay, summit } from "../../__fixtures__/polls-overview";
import {
  DEFAULT_OVERVIEW_FILTERS,
  hasActiveOverviewFilters,
  liveNow,
  overviewTotals,
  pollCount,
  pollsBreakdown,
  pollsHeadline,
} from "../polls-overview";
import { toOverviewEvents } from "../polls-overview-map";

const [summitEvent, dataEvent] = toOverviewEvents([summit, dataDay]);

describe("overviewTotals (one event's card)", () => {
  it("adds up an event's sessions, polls, votes and reach", () => {
    expect(overviewTotals([summitEvent])).toEqual({
      sessions: 2,
      sessionsWithPolls: 1,
      polls: 5,
      openPolls: 1,
      sessionsWithOpenPoll: 1,
      eventsWithOpenPoll: 1,
      votes: 532,
      averageReach: 81,
      liveSessions: 1,
      events: 1,
      eventsUsingPolls: 1,
      organizers: 1,
    });
  });

  it("has no average reach when no session has one, and counts zero for nothing", () => {
    const empty = overviewTotals([]);

    expect(empty.averageReach).toBeNull();
    expect(empty.polls).toBe(0);
    expect(empty.votes).toBe(0);
  });

  it("counts an event as using polls only when one of its sessions has a poll", () => {
    const noPolls = {
      ...summitEvent,
      sessions: summitEvent.sessions.map((session) => ({
        ...session,
        polls: { open: 0, closed: 0, draft: 0 },
      })),
    };

    expect(overviewTotals([noPolls]).eventsUsingPolls).toBe(0);
  });
});

describe("liveNow", () => {
  it("lists the sessions running now, with their event", () => {
    const live = liveNow([summitEvent, dataEvent]);

    expect(live.map(({ session }) => session.title)).toEqual([
      "Opening Keynote",
    ]);
    expect(live[0].event.id).toBe(summit.id);
  });

  it("lists nothing when no session is live", () => {
    expect(liveNow([dataEvent])).toEqual([]);
  });
});

describe("hasActiveOverviewFilters", () => {
  it("says when any filter is on", () => {
    expect(hasActiveOverviewFilters(DEFAULT_OVERVIEW_FILTERS)).toBe(false);
    expect(
      hasActiveOverviewFilters({ ...DEFAULT_OVERVIEW_FILTERS, status: "live" }),
    ).toBe(true);
    expect(
      hasActiveOverviewFilters({ ...DEFAULT_OVERVIEW_FILTERS, eventId: "e-1" }),
    ).toBe(true);
    expect(
      hasActiveOverviewFilters({
        ...DEFAULT_OVERVIEW_FILTERS,
        organizerId: "o-1",
      }),
    ).toBe(true);
  });
});

describe("the words of a session row", () => {
  it("counts the polls", () => {
    expect(pollCount({ open: 1, closed: 2, draft: 2 })).toBe(5);
  });

  it("says no polls yet, one poll, or many", () => {
    expect(pollsHeadline({ open: 0, closed: 0, draft: 0 })).toBe(
      "No polls yet",
    );
    expect(pollsHeadline({ open: 0, closed: 0, draft: 1 })).toBe("1 poll");
    expect(pollsHeadline({ open: 1, closed: 2, draft: 2 })).toBe("5 polls");
  });

  it("lists only the kinds there are", () => {
    expect(pollsBreakdown({ open: 1, closed: 2, draft: 2 })).toBe(
      "1 open · 2 closed · 2 draft",
    );
    expect(pollsBreakdown({ open: 0, closed: 3, draft: 0 })).toBe("3 closed");
    expect(pollsBreakdown({ open: 0, closed: 0, draft: 0 })).toBeNull();
  });
});
