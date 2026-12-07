import {
  DEFAULT_MY_SESSION_FILTERS,
  isFilteringMySessions,
  isFinished,
  MY_SESSION_TABS,
  MY_SESSION_TYPE_OPTIONS,
  mySessionBadge,
  mySessionSubline,
} from "../my-session-display";

const at = (iso: string) => Date.parse(iso);
const NOW = at("2026-12-04T06:00:00.000Z");

const upcoming = {
  status: "scheduled" as const,
  endAt: "2026-12-04T09:00:00.000Z",
};
const over = {
  status: "scheduled" as const,
  endAt: "2026-12-04T05:00:00.000Z",
};

describe("MY_SESSION_TABS", () => {
  it("has one tab for each value of the API's status query, All first", () => {
    expect(MY_SESSION_TABS.map((tab) => tab.key)).toEqual([
      "all",
      "scheduled",
      "draft",
      "cancelled",
      "past",
    ]);
  });
});

describe("isFilteringMySessions", () => {
  it("is false with the defaults, true as soon as anything narrows the list", () => {
    expect(isFilteringMySessions("all", DEFAULT_MY_SESSION_FILTERS)).toBe(
      false,
    );
    expect(isFilteringMySessions("past", DEFAULT_MY_SESSION_FILTERS)).toBe(
      true,
    );
    expect(
      isFilteringMySessions("all", {
        ...DEFAULT_MY_SESSION_FILTERS,
        search: " next ",
      }),
    ).toBe(true);
    expect(
      isFilteringMySessions("all", {
        ...DEFAULT_MY_SESSION_FILTERS,
        eventId: "e1",
      }),
    ).toBe(true);
    expect(
      isFilteringMySessions("all", {
        ...DEFAULT_MY_SESSION_FILTERS,
        type: "talk",
      }),
    ).toBe(true);
  });

  it("ignores a search of spaces and the sort", () => {
    expect(
      isFilteringMySessions("all", {
        ...DEFAULT_MY_SESSION_FILTERS,
        search: "   ",
        sort: "registrations",
      }),
    ).toBe(false);
  });
});

describe("isFinished", () => {
  it("is true only for a scheduled session whose end has passed", () => {
    expect(isFinished(over, NOW)).toBe(true);
    expect(isFinished(upcoming, NOW)).toBe(false);
    expect(isFinished({ status: "draft", endAt: null }, NOW)).toBe(false);
    expect(isFinished({ status: "cancelled", endAt: over.endAt }, NOW)).toBe(
      false,
    );
  });

  it("counts the end moment itself as over", () => {
    expect(isFinished(upcoming, at(upcoming.endAt))).toBe(true);
  });
});

describe("mySessionBadge", () => {
  it("says Scheduled, Draft and Cancelled, and Completed once a scheduled session is over", () => {
    expect(mySessionBadge(upcoming, NOW).label).toBe("Scheduled");
    expect(mySessionBadge(over, NOW).label).toBe("Completed");
    expect(mySessionBadge({ status: "draft", endAt: null }, NOW).label).toBe(
      "Draft",
    );
    expect(
      mySessionBadge({ status: "cancelled", endAt: over.endAt }, NOW),
    ).toEqual({ label: "Cancelled", tone: "danger" });
  });
});

describe("mySessionSubline", () => {
  it("is the format and the mode", () => {
    expect(
      mySessionSubline({
        type: "workshop",
        mode: "hybrid",
        status: "scheduled",
        updatedAt: "2026-12-01T08:00:00.000Z",
      }),
    ).toBe("Workshop · Hybrid");
  });

  it("adds when a draft was last edited", () => {
    expect(
      mySessionSubline({
        type: "talk",
        mode: "in_person",
        status: "draft",
        updatedAt: "2026-05-25T08:00:00.000Z",
      }),
    ).toBe("Talk · In person · Last edited 25 May 2026");
  });
});

describe("MY_SESSION_TYPE_OPTIONS", () => {
  it("offers the database's own formats", () => {
    expect(MY_SESSION_TYPE_OPTIONS.map((option) => option.value)).toEqual([
      "talk",
      "workshop",
      "panel",
      "keynote",
    ]);
  });
});
