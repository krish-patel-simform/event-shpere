import {
  fillDays,
  indiaDay,
  MAX_FILLED_DAYS,
  periodStart,
  startOfIndiaDay,
} from "../earnings-range";

// 2026-12-01 20:00 UTC is already 2026-12-02 01:30 in India.
const NOW = new Date("2026-12-01T20:00:00.000Z");

describe("India days", () => {
  it("puts a moment on the day the clock in India shows", () => {
    expect(indiaDay(new Date("2026-12-01T18:29:59.000Z"))).toBe("2026-12-01");
    expect(indiaDay(new Date("2026-12-01T18:30:00.000Z"))).toBe("2026-12-02");
  });

  it("starts a day at 00:00 in India", () => {
    expect(startOfIndiaDay(NOW).toISOString()).toBe("2026-12-01T18:30:00.000Z");
  });
});

describe("periodStart", () => {
  it("starts the last 7 days on the 6th day before today (7 bars)", () => {
    expect(indiaDay(periodStart("7_days", NOW)!)).toBe("2026-11-26");
  });

  it("starts the last 30 and 90 days on the 29th and 89th day before today", () => {
    expect(indiaDay(periodStart("30_days", NOW)!)).toBe("2026-11-03");
    expect(indiaDay(periodStart("90_days", NOW)!)).toBe("2026-09-04");
  });

  it("starts this year on 1 January in India, even on 31 Dec evening UTC", () => {
    const newYearInIndia = new Date("2026-12-31T19:00:00.000Z");
    expect(periodStart("this_year", newYearInIndia)!.toISOString()).toBe(
      "2026-12-31T18:30:00.000Z",
    );
    expect(periodStart("this_year", NOW)!.toISOString()).toBe(
      "2025-12-31T18:30:00.000Z",
    );
  });

  it("has no start for all time", () => {
    expect(periodStart("all_time", NOW)).toBeNull();
  });
});

describe("fillDays", () => {
  const day = (date: string, amountCents: number) => ({
    date,
    count: 1,
    amountCents,
  });

  it("adds a zero bar for every quiet day between the first and the last day", () => {
    const days = fillDays(
      [day("2026-11-29", 500), day("2026-12-01", 700)],
      "2026-11-28",
      "2026-12-02",
    );
    expect(days.map((d) => [d.date, d.amountCents])).toEqual([
      ["2026-11-28", 0],
      ["2026-11-29", 500],
      ["2026-11-30", 0],
      ["2026-12-01", 700],
      ["2026-12-02", 0],
    ]);
  });

  it("starts at the oldest day with data when there is no first day (all time)", () => {
    const days = fillDays(
      [day("2026-12-01", 700), day("2026-11-29", 500)],
      null,
      "2026-12-02",
    );
    expect(days.map((d) => d.date)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("returns nothing when there is no first day and no data", () => {
    expect(fillDays([], null, "2026-12-02")).toEqual([]);
  });

  it("lists only the days with activity when the span is longer than the limit", () => {
    const days = fillDays(
      [day("2026-12-01", 700), day("2026-01-05", 500)],
      null,
      "2026-12-02",
    );
    expect(MAX_FILLED_DAYS).toBe(120);
    expect(days.map((d) => d.date)).toEqual(["2026-01-05", "2026-12-01"]);
  });
});
