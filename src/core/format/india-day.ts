// Date and time text for screens that span many events (the personal agenda, the speaker's
// schedule). Always India time (IST, the zone every event and venue uses by default, like the
// session page) and en-GB, so the server and the browser print the same text (the browser's own
// zone would differ and break hydration). One zone is used for all of it: times, the day a
// session falls on, and the day windows the API filters by. IST is a fixed +05:30 (no daylight saving). The parts are joined here
// because Intl's own joiner varies by ICU version ("Wed 9 Dec" vs "Wed, 9 Dec").

export const AGENDA_TIME_ZONE = "Asia/Kolkata";
const OFFSET_TEXT = "+05:30";
const OFFSET_MS = 5.5 * 3_600_000;

function parts(iso: string, options: Intl.DateTimeFormatOptions) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    ...options,
    timeZone: AGENDA_TIME_ZONE,
  }).formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    formatted.find((part) => part.type === type)?.value ?? "";
  return get;
}

/** "10:30" (24 hour). */
export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: AGENDA_TIME_ZONE,
  }).format(new Date(iso));
}

/** "10:30–11:30" */
export function formatRange(startsAt: string, endsAt: string): string {
  return `${formatClock(startsAt)}–${formatClock(endsAt)}`;
}

/** "2026-12-09": the IST day, used to group sessions and as the key of a day tab. */
export function dayKey(iso: string): string {
  return new Date(new Date(iso).getTime() + OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** "Wed 9 Dec" */
export function formatDayShort(iso: string): string {
  const get = parts(iso, { weekday: "short", day: "numeric", month: "short" });
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

/** "Wed 9 Dec 2026" */
/**
 * When a saved copy was made, for "saved today, 10:30" or "saved Wed 9 Dec 2026, 10:30". The day
 * is spelled out when it is not today (an agenda opened days later, offline, must not look new).
 */
export function formatSavedAt(savedAtIso: string, nowIso: string): string {
  const clock = formatClock(savedAtIso);
  return formatDayLong(savedAtIso) === formatDayLong(nowIso)
    ? `today, ${clock}`
    : `${formatDayLong(savedAtIso)}, ${clock}`;
}

export function formatDayLong(iso: string): string {
  const get = parts(iso, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`;
}

/** "9 Dec 2026" */
export function formatDate(iso: string): string {
  const get = parts(iso, { day: "numeric", month: "short", year: "numeric" });
  return `${get("day")} ${get("month")} ${get("year")}`;
}

/** "Wed 9 – Fri 11 Dec 2026", or the one day when the event lasts a day. */
export function formatSpan(startsAt: string, endsAt: string): string {
  if (dayKey(startsAt) === dayKey(endsAt)) return formatDayLong(startsAt);
  const from = parts(startsAt, { weekday: "short", day: "numeric" });
  const to = parts(endsAt, { weekday: "short", day: "numeric" });
  const tail = parts(endsAt, { month: "short", year: "numeric" });
  return `${from("weekday")} ${from("day")} – ${to("weekday")} ${to("day")} ${tail("month")} ${tail("year")}`;
}

/** Minutes between two ISO times (0 when the end is not after the start). */
export function durationMinutes(startsAt: string, endsAt: string): number {
  return Math.max(
    0,
    Math.round(
      (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60_000,
    ),
  );
}

/** "45 min", "1 h", "1 h 45 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Every day key from the first to the last day, both included. */
export function daysBetween(startsAt: string, endsAt: string): string[] {
  const keys: string[] = [];
  const last = utcMidnight(dayKey(endsAt)).getTime();
  for (
    let moment = utcMidnight(dayKey(startsAt)).getTime();
    moment <= last;
    moment += 86_400_000
  ) {
    keys.push(new Date(moment).toISOString().slice(0, 10));
  }
  return keys;
}

/** The first moment of a day key (midnight IST), as an ISO text. */
export function dayStart(key: string): string {
  return new Date(`${key}T00:00:00.000${OFFSET_TEXT}`).toISOString();
}

// Calendar arithmetic on day keys; the date part only, so the zone does not matter.
const utcMidnight = (key: string) => new Date(`${key}T00:00:00.000Z`);

/**
 * The same day some months later (or earlier). A day the month does not have lands on its last
 * day: one month after 31 December is 31 January, one month after 31 January is 28 February.
 */
export function addMonths(key: string, months: number): string {
  const date = utcMidnight(key);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

/** The day key `days` after (or before) another. */
export function addDays(key: string, days: number): string {
  return new Date(utcMidnight(key).getTime() + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}
