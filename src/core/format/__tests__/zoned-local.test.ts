import { toZonedLocalInput, zonedLocalToDate } from "../zoned-local";

describe("toZonedLocalInput", () => {
  it("is the minute on the clock of the zone, not of UTC", () => {
    const instant = new Date("2026-12-10T08:35:40.000Z");

    expect(toZonedLocalInput(instant, "Asia/Kolkata")).toBe("2026-12-10T14:05");
    expect(toZonedLocalInput(instant, "UTC")).toBe("2026-12-10T08:35");
  });

  it("moves to the next day when the zone is ahead of UTC", () => {
    expect(
      toZonedLocalInput(new Date("2026-12-10T20:00:00.000Z"), "Asia/Kolkata"),
    ).toBe("2026-12-11T01:30");
  });
});

describe("zonedLocalToDate", () => {
  it("reads the text on the clock of the zone", () => {
    expect(zonedLocalToDate("2026-12-10T14:05", "Asia/Kolkata")).toEqual(
      new Date("2026-12-10T08:35:00.000Z"),
    );
    expect(zonedLocalToDate("2026-12-10T14:05", "UTC")).toEqual(
      new Date("2026-12-10T14:05:00.000Z"),
    );
  });

  it("is the reverse of toZonedLocalInput", () => {
    const text = "2027-03-01T00:00";

    expect(
      toZonedLocalInput(
        zonedLocalToDate(text, "Asia/Kolkata") as Date,
        "Asia/Kolkata",
      ),
    ).toBe(text);
  });

  it("follows the zone's daylight saving", () => {
    // New York is UTC-5 in winter and UTC-4 in summer.
    expect(zonedLocalToDate("2026-01-15T09:00", "America/New_York")).toEqual(
      new Date("2026-01-15T14:00:00.000Z"),
    );
    expect(zonedLocalToDate("2026-07-15T09:00", "America/New_York")).toEqual(
      new Date("2026-07-15T13:00:00.000Z"),
    );
  });

  it("is null for text that is not a real date and time", () => {
    expect(zonedLocalToDate("", "UTC")).toBeNull();
    expect(zonedLocalToDate("tomorrow", "UTC")).toBeNull();
    expect(zonedLocalToDate("2026-12-10", "UTC")).toBeNull();
    expect(zonedLocalToDate("2026-02-31T10:00", "UTC")).toBeNull();
    expect(zonedLocalToDate("2026-12-10T25:00", "UTC")).toBeNull();
  });
});
