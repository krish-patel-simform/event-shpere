// The text a <input type="datetime-local"> holds ("2026-12-10T14:05") has NO time zone: it is a
// wall clock. These two functions translate between that text and a real moment, for an event's
// own IANA zone, so the person types the time they read on the session's clock whatever zone
// their browser is in.

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The wall-clock numbers of a moment in `timeZone`, as if they were UTC (so they can be subtracted). */
function wallClockAsUtc(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
}

/** "2026-12-10T14:05": the minute a moment falls in, on the clock of `timeZone`. */
export function toZonedLocalInput(instant: Date, timeZone: string): string {
  const wall = new Date(wallClockAsUtc(instant, timeZone));
  return wall.toISOString().slice(0, 16);
}

/**
 * The moment a wall-clock text ("2026-12-10T14:05") is, on the clock of `timeZone`. Null when the
 * text is not a real date and time. A time that does not exist (the hour skipped when clocks go
 * forward) or exists twice (the hour repeated when they go back) gets the nearest valid moment;
 * the zones this app uses have no daylight saving, so it does not come up in practice.
 */
export function zonedLocalToDate(local: string, timeZone: string): Date | null {
  const match = LOCAL_PATTERN.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asUtc);
  // Date.UTC rolls 31 Feb over to March: a text that does not survive the round trip is not a date.
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour
  ) {
    return null;
  }
  // The zone's offset at that wall time, found from the moment it would be if the zone were UTC;
  // asked a second time at the corrected moment, so a daylight-saving change in between is
  // handled.
  const offsetAt = (instant: number) =>
    wallClockAsUtc(new Date(instant), timeZone) - instant;
  const first = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(first));
}
