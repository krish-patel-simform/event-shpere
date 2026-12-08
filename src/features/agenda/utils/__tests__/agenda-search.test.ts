import { session } from "../../__fixtures__/agenda";
import {
  daysWithSessions,
  planningWindow,
  searchSessions,
} from "../agenda-search";
import { addMonths } from "../agenda-time";

const NOW = "2026-12-07T09:00:00.000Z";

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
    expect(planningWindow(NOW)).toEqual({
      from: "2026-12-07",
      to: "2027-01-07",
    });
  });
});

describe("daysWithSessions", () => {
  it("lists each day that has a session once, in order, for the calendar dots", () => {
    const later = {
      ...session("later", "10:00", "11:00"),
      startsAt: "2026-12-11T10:00:00.000Z",
      endsAt: "2026-12-11T11:00:00.000Z",
    };
    expect(
      daysWithSessions([
        later,
        session("a", "10:00", "11:00"),
        session("b", "12:00", "13:00"),
      ]),
    ).toEqual(["2026-12-09", "2026-12-11"]);
  });
});

describe("searchSessions", () => {
  const sessions = [
    session("1", "10:00", "11:00", {
      title: "Designing Accessible Tables",
      speakers: ["Meera Joshi"],
      hall: "Hall B",
    }),
    session("2", "12:00", "13:00", { title: "Edge Rendering" }),
  ];

  it("matches the title, a speaker or the hall, ignoring case", () => {
    expect(searchSessions("ACCESSIBLE", sessions)).toHaveLength(1);
    expect(searchSessions("meera", sessions)).toHaveLength(1);
    expect(searchSessions("hall b", sessions)).toHaveLength(1);
  });

  it("matches nothing for an empty or unknown query", () => {
    expect(searchSessions("  ", sessions)).toEqual([]);
    expect(searchSessions("kubernetes", sessions)).toEqual([]);
  });
});
