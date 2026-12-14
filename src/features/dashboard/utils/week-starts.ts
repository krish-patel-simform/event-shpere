const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday 00:00 UTC of the week `date` falls in. */
export function startOfWeekUtc(date: Date): Date {
  const midnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  // getUTCDay(): 0 = Sunday … 6 = Saturday. Days since Monday: Monday 0 … Sunday 6.
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(midnight - sinceMonday * DAY_MS);
}

/**
 * The first day (Monday, UTC) of each of the last `count` weeks, this week included, oldest
 * first, as yyyy-mm-dd. It matches Postgres `date_trunc('week', …)`, which also starts on Monday.
 */
export function lastWeekStarts(now: Date, count: number): string[] {
  const thisWeek = startOfWeekUtc(now).getTime();
  return Array.from({ length: count }, (_, index) =>
    new Date(thisWeek - (count - 1 - index) * 7 * DAY_MS)
      .toISOString()
      .slice(0, 10),
  );
}
