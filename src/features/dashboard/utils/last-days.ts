import { addDays, dayKey } from "@/src/core/format/india-day";

/**
 * The last `count` days (IST) as yyyy-mm-dd, oldest first, today last. A day is the IST day the
 * instant falls in, like everywhere else in the app (the agenda, the speaker's schedule), and
 * what the repositories group by (`Asia/Kolkata`), so the days and the counts always line up.
 */
export function lastDays(now: Date, count: number): string[] {
  const today = dayKey(now.toISOString());
  return Array.from({ length: count }, (_, index) =>
    addDays(today, -(count - 1 - index)),
  );
}
