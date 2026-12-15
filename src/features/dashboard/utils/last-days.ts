const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The last `count` days (UTC) as yyyy-mm-dd, oldest first, today last. A day is the date part of
 * the instant in UTC, which is what the repository groups by, so the two always line up.
 */
export function lastDays(now: Date, count: number): string[] {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Array.from({ length: count }, (_, index) =>
    new Date(today - (count - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
}
