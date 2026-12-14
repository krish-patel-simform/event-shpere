import { lastWeekStarts, startOfWeekUtc } from "../week-starts";

describe("startOfWeekUtc", () => {
  it.each([
    ["a Monday stays the same day", "2026-12-14T10:30:00Z", "2026-12-14"],
    ["a Wednesday goes back to Monday", "2026-12-16T23:59:59Z", "2026-12-14"],
    [
      "a Sunday goes back six days, not forward",
      "2026-12-20T12:00:00Z",
      "2026-12-14",
    ],
    ["a week across a month end", "2026-12-02T08:00:00Z", "2026-11-30"],
    ["a week across a year end", "2027-01-01T00:00:00Z", "2026-12-28"],
  ])("%s", (_name, input, expected) => {
    const monday = startOfWeekUtc(new Date(input));

    expect(monday.toISOString()).toBe(`${expected}T00:00:00.000Z`);
  });
});

describe("lastWeekStarts", () => {
  it("lists the Mondays of the last weeks, oldest first, this week last", () => {
    expect(lastWeekStarts(new Date("2026-12-16T10:00:00Z"), 3)).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
    ]);
  });

  it("gives as many weeks as asked, with no gap", () => {
    const weeks = lastWeekStarts(new Date("2026-12-14T00:00:00Z"), 8);

    expect(weeks).toHaveLength(8);
    for (let i = 1; i < weeks.length; i++) {
      const gap =
        (Date.parse(weeks[i]) - Date.parse(weeks[i - 1])) / (24 * 3600 * 1000);
      expect(gap).toBe(7);
    }
  });

  it("is not thrown off by a time just before midnight UTC", () => {
    expect(lastWeekStarts(new Date("2026-12-20T23:59:59Z"), 1)).toEqual([
      "2026-12-14",
    ]);
  });
});
