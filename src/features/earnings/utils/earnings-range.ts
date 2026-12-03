import type { OverviewPeriod } from "../schemas/earnings-overview.schemas";

// Pure date rules of the overview, kept out of the SQL so they are tested alone. A "day" is a day
// of the clock in India (UTC+5:30 all year, no daylight saving), so a day boundary is a fixed offset.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** More bars than this and the chart shows only the days that had activity, not every day. */
export const MAX_FILLED_DAYS = 120;

/** "2026-12-01": the India calendar day this moment falls on. */
export function indiaDay(moment: Date): string {
  return new Date(moment.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The first moment (00:00 in India) of the India day this moment falls on. */
export function startOfIndiaDay(moment: Date): Date {
  const shifted = moment.getTime() + IST_OFFSET_MS;
  return new Date(shifted - (shifted % DAY_MS) - IST_OFFSET_MS);
}

/**
 * Where a period begins, or null for "all time". "Last 7 days" is today and the 6 days before it,
 * so it is exactly 7 bars; "this year" starts on 1 January in India.
 */
export function periodStart(period: OverviewPeriod, now: Date): Date | null {
  switch (period) {
    case "7_days":
      return new Date(startOfIndiaDay(now).getTime() - 6 * DAY_MS);
    case "30_days":
      return new Date(startOfIndiaDay(now).getTime() - 29 * DAY_MS);
    case "90_days":
      return new Date(startOfIndiaDay(now).getTime() - 89 * DAY_MS);
    case "this_year": {
      const year = new Date(now.getTime() + IST_OFFSET_MS).getUTCFullYear();
      return new Date(`${year}-01-01T00:00:00+05:30`);
    }
    case "all_time":
      return null;
  }
}

type DayLike = { date: string; count: number; amountCents: number };

/**
 * The chart's days, oldest first. Every day from `firstDay` to `lastDay` is there (a quiet day is a
 * zero bar) as long as that is at most MAX_FILLED_DAYS; a longer span lists only the days that had
 * activity, so "all time" does not draw thousands of empty bars.
 */
export function fillDays<T extends DayLike>(
  days: readonly T[],
  firstDay: string | null,
  lastDay: string,
): DayLike[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = firstDay ?? sorted[0]?.date;
  if (!first) return [];

  const span =
    Math.round(
      (Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) /
        DAY_MS,
    ) + 1;
  if (span > MAX_FILLED_DAYS || span < 1) return sorted;

  const filled: DayLike[] = [];
  for (let step = 0; step < span; step += 1) {
    const date = new Date(Date.parse(`${first}T00:00:00Z`) + step * DAY_MS)
      .toISOString()
      .slice(0, 10);
    filled.push(byDate.get(date) ?? { date, count: 0, amountCents: 0 });
  }
  return filled;
}
