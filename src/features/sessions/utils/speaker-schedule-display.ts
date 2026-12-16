import type { ScheduleItemDto } from "../schemas/speaker-schedule.schemas";
import { SESSION_TYPE_LABELS } from "./organizer-session-display";

// How the speaker's "My schedule" says things. Plain functions, no React. Days are IST day keys
// ("2026-12-09"), which sort as text; the clock is passed in (`now`, in ms), so a result never
// depends on when a test runs.

/** The first and last day the calendar lets the person choose, and where it starts. */
export type ScheduleWindow = { min: string; max: string; start: string };

/**
 * What the calendar covers: every day with a session, widened to include today (so "Today" is
 * always reachable). It opens on the next day with a session (today counts), or, when all of them
 * are past, on the last one; with no sessions at all, on today.
 */
export function scheduleWindow(
  days: readonly string[],
  today: string,
): ScheduleWindow {
  if (days.length === 0) return { min: today, max: today, start: today };
  const sorted = [...days].sort((a, b) => a.localeCompare(b));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    min: first < today ? first : today,
    max: last > today ? last : today,
    start: sorted.find((day) => day >= today) ?? last,
  };
}

/**
 * The day to show: the one the person picked, kept inside the calendar's range. Switching to
 * "My items" can shrink the range, and a picked day outside it would be a day the calendar cannot
 * show as chosen.
 */
export function clampDay(day: string, window: ScheduleWindow): string {
  if (day < window.min) return window.min;
  if (day > window.max) return window.max;
  return day;
}

/** Everyone presenting but the signed-in speaker, in the organizer's order. */
export function coSpeakerNames(item: ScheduleItemDto): string[] {
  return item.speakers
    .filter((speaker) => !speaker.isYou)
    .map((speaker) => speaker.name);
}

/**
 * "with Vikram Mehta" for the speaker's own session (the co-speakers), "Meera Joshi" for someone
 * else's (all of its presenters). Empty when there is nobody to name.
 */
export function presentersText(item: ScheduleItemDto): string {
  if (item.isMine) {
    const others = coSpeakerNames(item);
    return others.length > 0 ? `with ${others.join(", ")}` : "";
  }
  return item.speakers.map((speaker) => speaker.name).join(", ");
}

/** "Hall B · Talk" (an online session has no hall). */
export function placeAndType(item: ScheduleItemDto): string {
  return `${item.hallName ?? "Online"} · ${SESSION_TYPE_LABELS[item.type]}`;
}

/** The session is running at `now`. A cancelled one never is. */
export function isLiveNow(item: ScheduleItemDto, now: number): boolean {
  return (
    item.status === "scheduled" &&
    new Date(item.startAt).getTime() <= now &&
    now < new Date(item.endAt).getTime()
  );
}

/** "248 registered", or "38 / 40 seats" when the hall has a limit. */
export function seatsText(item: ScheduleItemDto): string {
  const { registered, capacity } = item.registrations;
  return capacity === null
    ? `${registered} registered`
    : `${registered} / ${capacity} seats`;
}

/** "1 session", "3 sessions". */
export function sessionCountText(count: number): string {
  return `${count} ${count === 1 ? "session" : "sessions"}`;
}
