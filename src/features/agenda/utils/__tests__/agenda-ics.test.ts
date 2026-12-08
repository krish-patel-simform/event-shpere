import { afternoon, morning, session } from "../../__fixtures__/agenda";
import { buildIcs } from "../agenda-ics";
import {
  dayKey,
  formatClock,
  formatDuration,
  formatRange,
  formatSpan,
} from "../agenda-time";

const NOW = "2026-12-07T09:00:00.000Z";

describe("buildIcs", () => {
  it("writes one VEVENT per session in UTC, in time order", () => {
    const ics = buildIcs([afternoon, morning], NOW);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20261209T033000Z");
    expect(ics.indexOf("Session morning")).toBeLessThan(
      ics.indexOf("Session c"),
    );
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes commas and semicolons in the text", () => {
    const ics = buildIcs(
      [session("x", "09:00", "10:00", { title: "A, B; C" })],
      NOW,
    );
    expect(ics).toContain("SUMMARY:A\\, B\\; C");
  });

  it("is a calendar with no events when nothing is passed", () => {
    expect(buildIcs([], NOW)).not.toContain("BEGIN:VEVENT");
  });
});

describe("agenda time text", () => {
  it("writes lengths and ranges", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(330)).toBe("5 h 30 min");
    expect(formatRange(morning.startsAt, morning.endsAt)).toBe("09:00–10:00");
  });

  it("writes the span of an event", () => {
    expect(
      formatSpan(
        "2026-12-09T00:00:00.000+05:30",
        "2026-12-11T23:59:00.000+05:30",
      ),
    ).toBe("Wed 9 – Fri 11 Dec 2026");
  });

  it("shows India time, as the session page does: 03:30 UTC is 09:00", () => {
    expect(formatClock("2026-12-15T03:30:00.000Z")).toBe("09:00");
    expect(
      formatRange("2026-12-15T03:30:00.000Z", "2026-12-15T04:30:00.000Z"),
    ).toBe("09:00–10:00");
  });

  it("puts a session on its India day, even when UTC is still the day before", () => {
    expect(dayKey("2026-12-14T20:00:00.000Z")).toBe("2026-12-15");
  });
});
