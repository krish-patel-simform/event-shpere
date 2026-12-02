import { zonedParts } from "./format-zoned";

// Dates as the clock in India shows them, for the money screens (earnings, revenue): the events
// are in India, so every viewer reads the same day and time. Always the same zone, so the server
// and the browser print the same text.

export const INDIA_TIME_ZONE = "Asia/Kolkata";

/** "10 Nov 2026" */
export function formatDay(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "27 Nov" */
export function formatShortDay(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.day} ${p.month}`;
}

/** "Wed 2 Dec" */
export function formatWeekdayDay(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** "Fri 27 Nov 2026" */
export function formatLongDay(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}

/** "10 Nov 2026, 18:22" */
export function formatDayTime(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`;
}

/** "11:42" */
export function formatTime(iso: string): string {
  const p = zonedParts(iso, INDIA_TIME_ZONE);
  return `${p.hour}:${p.minute}`;
}

/** "Tue 10 Nov" for a calendar day written "2026-11-10" (a day, not a moment: no time zone shift). */
export function formatCalendarDay(day: string): string {
  const p = zonedParts(`${day}T12:00:00.000Z`, "UTC");
  return `${p.weekday} ${p.day} ${p.month}`;
}
