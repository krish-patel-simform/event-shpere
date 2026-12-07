import type { AgendaEvent } from "../../types/agenda.types";
import { session } from "../../__fixtures__/agenda";
import {
  daysWithSessions,
  eventsBeyondWindow,
  planningWindow,
  plannableSessions,
  searchSessions,
} from "../agenda-search";
import { addMonths } from "../agenda-time";

const event = (
  id: string,
  startsAt: string,
  registered = true,
): AgendaEvent => ({
  id,
  title: `Event ${id}`,
  startsAt,
  endsAt: startsAt,
  venue: "Hall",
  registered,
});

const NOW = "2026-12-07T09:00:00.000Z";
const window = planningWindow(NOW);

describe("addMonths", () => {
  it("moves by whole months and keeps the day when it can", () => {
    expect(addMonths("2026-12-07", 1)).toBe("2027-01-07");
    expect(addMonths("2027-01-09", -1)).toBe("2026-12-09");
  });

  it("lands on the last day of a shorter month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  });
});

describe("planningWindow", () => {
  it("runs from today to one month ahead", () => {
    expect(window).toEqual({ from: "2026-12-07", to: "2027-01-07" });
  });
});

describe("plannableSessions", () => {
  const events = [
    event("event-1", "2026-12-09T00:00:00.000Z"),
    event("event-2", "2026-12-09T00:00:00.000Z", false),
  ];
  const sessions = [
    session("in", "10:00", "11:00"),
    session("not-registered", "10:00", "11:00", { eventId: "event-2" }),
    {
      ...session("past", "10:00", "11:00"),
      startsAt: "2026-12-01T10:00:00.000Z",
      endsAt: "2026-12-01T11:00:00.000Z",
    },
    {
      ...session("later", "10:00", "11:00"),
      startsAt: "2027-01-20T10:00:00.000Z",
      endsAt: "2027-01-20T11:00:00.000Z",
    },
  ];

  it("keeps only registered events, from today to one month ahead", () => {
    expect(
      plannableSessions(sessions, events, window).map((s) => s.id),
    ).toEqual(["in"]);
  });

  it("marks the days that have sessions", () => {
    const plannable = plannableSessions(sessions, events, window);
    expect(daysWithSessions(plannable)).toEqual(["2026-12-09"]);
  });
});

describe("searchSessions", () => {
  const plannable = [
    session("1", "10:00", "11:00", {
      title: "Designing Accessible Tables",
      speakers: ["Meera Joshi"],
      hall: "Hall B",
    }),
    session("2", "12:00", "13:00", { title: "Edge Rendering" }),
  ];

  it("matches the title, a speaker or the hall, ignoring case", () => {
    expect(searchSessions("ACCESSIBLE", plannable)).toHaveLength(1);
    expect(searchSessions("meera", plannable)).toHaveLength(1);
    expect(searchSessions("hall b", plannable)).toHaveLength(1);
  });

  it("matches nothing for an empty or unknown query", () => {
    expect(searchSessions("  ", plannable)).toEqual([]);
    expect(searchSessions("kubernetes", plannable)).toEqual([]);
  });
});

describe("eventsBeyondWindow", () => {
  it("says from which day a later event's sessions appear", () => {
    const later = event("later", "2027-01-09T00:00:00.000Z");
    expect(eventsBeyondWindow([later], window)).toEqual([
      { event: later, appearsFrom: "2026-12-09" },
    ]);
  });

  it("skips events inside the window and events the person is not registered for", () => {
    expect(
      eventsBeyondWindow(
        [
          event("soon", "2026-12-20T00:00:00.000Z"),
          event("other", "2027-01-09T00:00:00.000Z", false),
        ],
        window,
      ),
    ).toEqual([]);
  });
});
