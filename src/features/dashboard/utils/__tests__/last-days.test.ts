import { lastDays } from "../last-days";

describe("lastDays", () => {
  it("lists the last days (UTC), oldest first, today last", () => {
    expect(lastDays(new Date("2026-12-14T10:30:00Z"), 3)).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
    ]);
  });

  it("crosses a month and a year end without a gap", () => {
    expect(lastDays(new Date("2027-01-02T00:00:00Z"), 4)).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("uses the UTC date, not the local one, just before midnight", () => {
    expect(lastDays(new Date("2026-12-14T23:59:59Z"), 1)).toEqual([
      "2026-12-14",
    ]);
    expect(lastDays(new Date("2026-12-15T00:00:00Z"), 1)).toEqual([
      "2026-12-15",
    ]);
  });

  it("gives as many days as asked", () => {
    expect(lastDays(new Date("2026-12-14T00:00:00Z"), 14)).toHaveLength(14);
  });
});
