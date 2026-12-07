import {
  countBySessionStatus,
  DEFAULT_OVERVIEW_FILTERS,
  filterOverview,
  hasActiveOverviewFilters,
  liveNow,
  organizersOf,
  overviewTotals,
  pollCount,
  pollsBreakdown,
  pollsHeadline,
} from "../polls-overview";
import { sampleOverview } from "../polls-overview.sample";

const admin = sampleOverview("admin");
const organizer = sampleOverview("organizer");

describe("sampleOverview", () => {
  it("gives each role only what it may see", () => {
    expect(admin.map((event) => event.id)).toEqual([
      "evt-summit",
      "evt-data",
      "evt-cloud",
      "evt-design",
      "evt-futures",
    ]);
    // The organizer runs two of them.
    expect(organizer.map((event) => event.id)).toEqual([
      "evt-summit",
      "evt-design",
    ]);
  });
});

describe("overviewTotals", () => {
  it("adds up the admin's figures", () => {
    expect(overviewTotals(admin)).toEqual({
      sessions: 16,
      sessionsWithPolls: 15,
      polls: 38,
      openPolls: 1,
      sessionsWithOpenPoll: 1,
      eventsWithOpenPoll: 1,
      votes: 5_721,
      averageReach: 78,
      liveSessions: 3,
      events: 5,
      eventsUsingPolls: 5,
      organizers: 4,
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
      ...admin[0],
      sessions: admin[0].sessions.map((session) => ({
        ...session,
        polls: { open: 0, closed: 0, draft: 0 },
      })),
    };

    expect(overviewTotals([noPolls]).eventsUsingPolls).toBe(0);
  });
});

describe("liveNow / countBySessionStatus", () => {
  it("lists the sessions running now, with their event", () => {
    const live = liveNow(admin);

    expect(live.map(({ session }) => session.id)).toEqual([
      "ses-keynote",
      "a1f3c9d2-1b7e-4c55-9a10-5d2f6e8b0a01",
      "ses-devex",
    ]);
    expect(live.every(({ event }) => event.id === "evt-summit")).toBe(true);
  });

  it("counts the sessions of each status", () => {
    expect(countBySessionStatus(admin)).toEqual({
      all: 16,
      live: 3,
      upcoming: 6,
      ended: 7,
    });
  });
});

describe("filterOverview", () => {
  it("keeps everything with the default filters, live events first", () => {
    const shown = filterOverview(admin, DEFAULT_OVERVIEW_FILTERS);

    expect(shown.map((event) => event.status)).toEqual([
      "live",
      "upcoming",
      "ended",
      "ended",
      "ended",
    ]);
  });

  it("keeps only the sessions of the chosen status and drops events left empty", () => {
    const shown = filterOverview(admin, {
      ...DEFAULT_OVERVIEW_FILTERS,
      status: "live",
    });

    expect(shown).toHaveLength(1);
    expect(shown[0].sessions.map((session) => session.status)).toEqual([
      "live",
      "live",
      "live",
    ]);
  });

  it("narrows to one event, or to one organizer's events", () => {
    expect(
      filterOverview(admin, {
        ...DEFAULT_OVERVIEW_FILTERS,
        eventId: "evt-data",
      }),
    ).toHaveLength(1);

    const kinetic = filterOverview(admin, {
      ...DEFAULT_OVERVIEW_FILTERS,
      organizerId: "org-kinetic",
    });
    expect(kinetic.map((event) => event.id)).toEqual([
      "evt-summit",
      "evt-design",
    ]);
  });

  it("does not hide an event that has sessions but no polls when all sessions are shown", () => {
    const quiet = { ...admin[0], sessions: [] };

    expect(filterOverview([quiet], DEFAULT_OVERVIEW_FILTERS)).toHaveLength(1);
    expect(
      filterOverview([quiet], { ...DEFAULT_OVERVIEW_FILTERS, status: "live" }),
    ).toHaveLength(0);
  });

  it("says when any filter is on", () => {
    expect(hasActiveOverviewFilters(DEFAULT_OVERVIEW_FILTERS)).toBe(false);
    expect(
      hasActiveOverviewFilters({ ...DEFAULT_OVERVIEW_FILTERS, status: "live" }),
    ).toBe(true);
  });
});

describe("organizersOf", () => {
  it("lists each organizer once", () => {
    expect(organizersOf(admin).map((o) => o.name)).toEqual([
      "Kinetic Events",
      "Orbit Community",
      "Cloudnine Meetups",
      "Brightside Events",
    ]);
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
