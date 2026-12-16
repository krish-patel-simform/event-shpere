import { daysInRange, resolveAnalyticsRange } from "../analytics-range";

describe("resolveAnalyticsRange", () => {
  // 10:00 UTC on 14 Dec is 15:30 IST on 14 Dec.
  const NOW = new Date("2026-12-14T10:00:00Z");

  it("is the last 30 days (IST), today included, when nothing is asked for", () => {
    const range = resolveAnalyticsRange({}, NOW);

    expect(range.from).toBe("2026-11-15");
    expect(range.to).toBe("2026-12-14");
  });

  it("starts at midnight IST on the first day and ends before midnight IST after the last", () => {
    const range = resolveAnalyticsRange(
      { from: "2026-12-01", to: "2026-12-03" },
      NOW,
    );

    expect(range.fromAt.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(range.toAt.toISOString()).toBe("2026-12-03T18:30:00.000Z");
  });

  it("counts 'today' by the IST day: 20:00 UTC on the 14th is already the 15th in India", () => {
    const range = resolveAnalyticsRange({}, new Date("2026-12-14T20:00:00Z"));

    expect(range.to).toBe("2026-12-15");
  });

  it("crosses a year end", () => {
    const range = resolveAnalyticsRange({}, new Date("2027-01-10T10:00:00Z"));

    expect(range.from).toBe("2026-12-12");
    expect(range.to).toBe("2027-01-10");
  });
});

describe("daysInRange", () => {
  it("lists every day, both ends included, oldest first", () => {
    expect(daysInRange("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("is one day when the range is one day", () => {
    expect(daysInRange("2026-12-14", "2026-12-14")).toEqual(["2026-12-14"]);
  });
});
