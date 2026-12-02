import {
  formatCalendarDay,
  formatDay,
  formatDayTime,
  formatLongDay,
  formatShortDay,
  formatTime,
  formatWeekdayDay,
} from "../format-india";

describe("dates in India time", () => {
  // 12:52 UTC is 18:22 in India.
  const iso = "2026-11-10T12:52:00.000Z";

  it("writes a moment the way the clock in India shows it", () => {
    expect(formatDay(iso)).toBe("10 Nov 2026");
    expect(formatShortDay(iso)).toBe("10 Nov");
    expect(formatTime(iso)).toBe("18:22");
    expect(formatDayTime(iso)).toBe("10 Nov 2026, 18:22");
    expect(formatWeekdayDay(iso)).toBe("Tue 10 Nov");
    expect(formatLongDay(iso)).toBe("Tue 10 Nov 2026");
  });

  it("moves to the next day when it is already tomorrow in India", () => {
    // 20:00 UTC on 31 Oct is 01:30 on 1 Nov in India.
    expect(formatShortDay("2026-10-31T20:00:00.000Z")).toBe("1 Nov");
    expect(formatTime("2026-10-31T20:00:00.000Z")).toBe("01:30");
  });

  it("writes a calendar day without shifting it", () => {
    expect(formatCalendarDay("2026-11-10")).toBe("Tue 10 Nov");
    expect(formatCalendarDay("2026-12-01")).toBe("Tue 1 Dec");
    expect(formatCalendarDay("2027-01-01")).toBe("Fri 1 Jan");
  });
});
