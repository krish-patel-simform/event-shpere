import { lastDays } from "../last-days";

describe("lastDays", () => {
  it("lists the last days (IST), oldest first, today last", () => {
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

  it("uses the IST date, which is already the next day from 18:30 UTC", () => {
    // 23:59:59 IST on the 14th, then midnight IST: the 15th has begun.
    expect(lastDays(new Date("2026-12-14T18:29:59Z"), 1)).toEqual([
      "2026-12-14",
    ]);
    expect(lastDays(new Date("2026-12-14T18:30:00Z"), 1)).toEqual([
      "2026-12-15",
    ]);
  });

  it("puts a booking made at 02:00 IST on the 10th on the 10th, not the 9th (it is 20:30 UTC on the 9th)", () => {
    const bookedAt = new Date("2026-12-09T20:30:00Z");

    expect(lastDays(bookedAt, 1)).toEqual(["2026-12-10"]);
  });

  it("gives as many days as asked", () => {
    expect(lastDays(new Date("2026-12-14T00:00:00Z"), 14)).toHaveLength(14);
  });
});
