import {
  daysUntil,
  fillPercent,
  formatDayMonth,
  formatDayShort,
  trendBarHeights,
} from "../session-display";

describe("dates", () => {
  it("formats the day in UTC", () => {
    expect(formatDayShort("2026-12-04T04:30:00.000Z")).toBe("Fri, 4 Dec");
    expect(formatDayMonth("2026-12-04T04:30:00.000Z")).toBe("4 Dec");
  });

  it("names a calendar day (midnight UTC) the same in every zone", () => {
    expect(formatDayMonth("2026-12-04T00:00:00.000Z")).toBe("4 Dec");
  });

  it("counts whole days until a date and never goes below 0", () => {
    expect(
      daysUntil("2026-11-15T23:59:00.000Z", "2026-10-27T09:00:00.000Z"),
    ).toBe(20);
    expect(
      daysUntil("2026-10-01T00:00:00.000Z", "2026-10-27T09:00:00.000Z"),
    ).toBe(0);
  });
});

describe("numbers", () => {
  it("computes the seat percentage, capped and safe for 0 seats", () => {
    expect(fillPercent(248, 300)).toBe(83);
    expect(fillPercent(310, 300)).toBe(100);
    expect(fillPercent(5, 0)).toBe(0);
  });

  it("scales the bars to the busiest day", () => {
    expect(
      trendBarHeights([
        { date: "2026-12-01", count: 10 },
        { date: "2026-12-02", count: 5 },
      ]),
    ).toEqual([100, 50]);
    expect(trendBarHeights([{ date: "2026-12-01", count: 0 }])).toEqual([0]);
    expect(trendBarHeights([])).toEqual([]);
  });
});
