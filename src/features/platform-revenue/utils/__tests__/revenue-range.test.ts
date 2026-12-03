import {
  bucketOf,
  groupByOf,
  groupDays,
  monthsBetween,
  rangeBounds,
  shiftDay,
} from "../revenue-range";

describe("rangeBounds", () => {
  it("runs from 00:00 on the first day to 00:00 on the day after the last, in India time", () => {
    const { start, end } = rangeBounds({
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(start.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });

  it("includes a payment made at 23:59 India time on the last day", () => {
    const { end } = rangeBounds({ from: "2026-11-30", to: "2026-11-30" });
    const lateEvening = new Date("2026-11-30T23:59:00+05:30");

    expect(lateEvening < end).toBe(true);
    expect(new Date("2026-12-01T00:00:00+05:30") < end).toBe(false);
  });

  it("crosses a month and a year end", () => {
    const { end } = rangeBounds({ from: "2026-12-30", to: "2026-12-31" });
    expect(end.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
});

describe("shiftDay", () => {
  it("moves a day key across months and years", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
  });
});

describe("monthsBetween and groupByOf", () => {
  it("counts whole months from the start", () => {
    expect(monthsBetween({ from: "2026-11-01", to: "2026-11-30" })).toBe(1);
    expect(monthsBetween({ from: "2026-01-01", to: "2026-12-31" })).toBe(12);
    expect(monthsBetween({ from: "2026-01-01", to: "2027-03-01" })).toBe(14);
  });

  it("groups by day, week or month by how long the range is", () => {
    expect(groupByOf({ from: "2026-11-01", to: "2026-12-01" })).toBe("day");
    expect(groupByOf({ from: "2026-11-01", to: "2026-12-02" })).toBe("week");
    // 120 days is the last range grouped by week; 121 days is grouped by month.
    expect(groupByOf({ from: "2026-08-03", to: "2026-11-30" })).toBe("week");
    expect(groupByOf({ from: "2026-08-02", to: "2026-11-30" })).toBe("month");
  });
});

describe("bucketOf", () => {
  it("leaves a day alone", () => {
    expect(bucketOf("2026-12-02", "day")).toBe("2026-12-02");
  });

  it("puts every day of a week on its Monday", () => {
    // 2026-11-30 is a Monday.
    expect(bucketOf("2026-11-30", "week")).toBe("2026-11-30");
    expect(bucketOf("2026-12-02", "week")).toBe("2026-11-30");
    expect(bucketOf("2026-12-06", "week")).toBe("2026-11-30");
    expect(bucketOf("2026-12-07", "week")).toBe("2026-12-07");
    // A Sunday belongs to the week before it.
    expect(bucketOf("2026-11-29", "week")).toBe("2026-11-23");
  });

  it("puts every day of a month on its first", () => {
    expect(bucketOf("2026-11-30", "month")).toBe("2026-11-01");
    expect(bucketOf("2026-12-01", "month")).toBe("2026-12-01");
  });
});

describe("groupDays", () => {
  const day = (date: string, count: number, feesCents: number) => ({
    date,
    count,
    feesCents,
  });

  it("gives a zero bar to every quiet day, so the chart has no gaps", () => {
    const bars = groupDays(
      [day("2026-12-01", 2, 1_000)],
      { from: "2026-11-30", to: "2026-12-02" },
      "day",
    );

    expect(bars).toEqual([
      day("2026-11-30", 0, 0),
      day("2026-12-01", 2, 1_000),
      day("2026-12-02", 0, 0),
    ]);
  });

  it("adds the days of a week together and keeps empty weeks", () => {
    const bars = groupDays(
      [
        day("2026-12-01", 1, 500),
        day("2026-12-03", 2, 700),
        day("2026-12-14", 1, 300),
      ],
      { from: "2026-11-30", to: "2026-12-20" },
      "week",
    );

    expect(bars).toEqual([
      day("2026-11-30", 3, 1_200),
      day("2026-12-07", 0, 0),
      day("2026-12-14", 1, 300),
    ]);
  });

  it("adds the days of a month together", () => {
    const bars = groupDays(
      [
        day("2026-10-15", 1, 500),
        day("2026-11-03", 2, 900),
        day("2026-11-28", 1, 100),
      ],
      { from: "2026-10-01", to: "2026-12-31" },
      "month",
    );

    expect(bars).toEqual([
      day("2026-10-01", 1, 500),
      day("2026-11-01", 3, 1_000),
      day("2026-12-01", 0, 0),
    ]);
  });

  it("keeps the total: nothing is lost or counted twice", () => {
    const days = [day("2026-12-01", 1, 500), day("2026-12-09", 4, 2_000)];
    const bars = groupDays(
      days,
      { from: "2026-11-25", to: "2026-12-12" },
      "week",
    );

    expect(bars.reduce((sum, bar) => sum + bar.feesCents, 0)).toBe(2_500);
    expect(bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(5);
  });
});
