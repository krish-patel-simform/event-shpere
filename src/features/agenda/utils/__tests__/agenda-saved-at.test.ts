import { formatSavedAt } from "../agenda-time";

// IST is +05:30, so 2026-12-09T05:00:00Z is 10:30 on 9 Dec in the agenda's zone.
describe("formatSavedAt", () => {
  it("says 'today' and the clock when the copy was made the same day", () => {
    expect(formatSavedAt("2026-12-09T05:00:00Z", "2026-12-09T09:00:00Z")).toBe(
      "today, 10:30",
    );
  });

  it("spells out the day when the copy is older, so an agenda opened days later does not look new", () => {
    expect(formatSavedAt("2026-12-09T05:00:00Z", "2026-12-12T09:00:00Z")).toBe(
      "Wed 9 Dec 2026, 10:30",
    );
  });

  it("compares the day in the agenda's zone, not in UTC", () => {
    // 20:00Z on the 9th is already 01:30 on the 10th in IST.
    expect(formatSavedAt("2026-12-09T20:00:00Z", "2026-12-10T04:00:00Z")).toBe(
      "today, 01:30",
    );
  });
});
