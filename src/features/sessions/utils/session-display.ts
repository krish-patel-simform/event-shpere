import type { RegistrationDay } from "../schemas/my-sessions.schemas";

//* Dates (UTC, so the server and the browser print the same text)

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Thu, 4 Dec" */
export function formatDayShort(iso: string): string {
  const date = new Date(iso);
  return `${WEEKDAY.format(date)}, ${DAY_MONTH.format(date)}`;
}

/** "4 Dec" */
export function formatDayMonth(iso: string): string {
  return DAY_MONTH.format(new Date(iso));
}

/** Whole days from `now` to `iso`, rounded up; never below 0. */
export function daysUntil(iso: string, now: string): number {
  const ms = new Date(iso).getTime() - new Date(now).getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

//* Registrations

/** Seats taken, as a whole percentage (0-100). */
export function fillPercent(registered: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return Math.min(100, Math.round((registered / capacity) * 100));
}

/** From this share of the seats on, the bar turns to the warning colour and the text says so. */
export const ALMOST_FULL_PERCENT = 90;

/** Heights (0-100) of the daily bars, relative to the busiest day. */
export function trendBarHeights(days: readonly RegistrationDay[]): number[] {
  const max = Math.max(0, ...days.map((day) => day.count));
  return days.map((day) =>
    max === 0 ? 0 : Math.round((day.count / max) * 100),
  );
}
