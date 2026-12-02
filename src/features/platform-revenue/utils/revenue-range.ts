// The date range of the revenue pages and how a range turns into SQL bounds and chart buckets.
// Pure and standalone (no UI, no payments barrel), so the server and the screens share ONE rule.
// A day is a day of the clock in India (UTC+5:30 all year, no daylight saving).

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

/** The longest range the revenue pages accept. */
export const MAX_RANGE_MONTHS = 12;

/** A range of whole days, written "2026-11-30" in India time, both ends included. */
export type DateRange = { from: string; to: string };

/** The India calendar day of a moment, "2026-11-10". */
export function dayKeyOf(iso: string | Date): string {
  const ms = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  return new Date(ms + IST_MS).toISOString().slice(0, 10);
}

/** A day key moved by `days` days. */
export function shiftDay(day: string, days: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** How many whole days a range covers, both ends included. */
export function daysIn(range: DateRange): number {
  return (
    Math.round(
      (new Date(`${range.to}T00:00:00Z`).getTime() -
        new Date(`${range.from}T00:00:00Z`).getTime()) /
        DAY_MS,
    ) + 1
  );
}

/**
 * How many months a range spans: the fewest whole months, counted from the start, that reach the
 * end. 1 Nov to 30 Nov is 1; 1 Jan to 31 Dec is 12; 1 Jan 2026 to 1 Mar 2027 is 14.
 */
export function monthsBetween(range: DateRange): number {
  const [fromYear, fromMonth, fromDay] = range.from.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  for (let months = 1; months < 1200; months += 1) {
    const year = fromYear + Math.floor((fromMonth - 1 + months) / 12);
    const month = ((fromMonth - 1 + months) % 12) + 1;
    // A start on the 31st reaches the last day of a shorter month.
    const day = Math.min(
      fromDay,
      new Date(Date.UTC(year, month, 0)).getUTCDate(),
    );
    if (`${year}-${pad(month)}-${pad(day)}` >= range.to) return months;
  }
  return 1200;
}

/** How the chart groups a range: a bar per day up to 31 days, per week up to 120 days, then per month. */
export function groupByOf(range: DateRange): "day" | "week" | "month" {
  const days = daysIn(range);
  if (days <= 31) return "day";
  if (days <= 120) return "week";
  return "month";
}

/**
 * The moments a range stands for: from 00:00 on its first day to 00:00 on the day AFTER its last
 * (exclusive), both in India time, so a payment at 23:59 on the last day is inside.
 */
export function rangeBounds(range: DateRange): { start: Date; end: Date } {
  return {
    start: new Date(`${range.from}T00:00:00+05:30`),
    end: new Date(`${shiftDay(range.to, 1)}T00:00:00+05:30`),
  };
}

export type ChartGrouping = "day" | "week" | "month";

/** The bucket a day belongs to: itself, the Monday of its week, or the first of its month. */
export function bucketOf(day: string, groupBy: ChartGrouping): string {
  if (groupBy === "day") return day;
  if (groupBy === "month") return `${day.slice(0, 8)}01`;
  // getUTCDay: 0 = Sunday ... 6 = Saturday; a week starts on Monday.
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, -((weekday + 6) % 7));
}

type DayTotal = { date: string; count: number; feesCents: number };

/**
 * The chart's bars, oldest first: the day totals added up per bucket, with every bucket of the
 * range present (a quiet day, week or month is a zero bar, not a gap).
 */
export function groupDays(
  days: readonly DayTotal[],
  range: DateRange,
  groupBy: ChartGrouping,
): DayTotal[] {
  const buckets = new Map<string, DayTotal>();
  // Every bucket from the range's first day to its last, created empty.
  for (let day = range.from; day <= range.to; day = shiftDay(day, 1)) {
    const key = bucketOf(day, groupBy);
    if (!buckets.has(key))
      buckets.set(key, { date: key, count: 0, feesCents: 0 });
  }
  for (const day of days) {
    const key = bucketOf(day.date, groupBy);
    const bucket = buckets.get(key) ?? { date: key, count: 0, feesCents: 0 };
    bucket.count += day.count;
    bucket.feesCents += day.feesCents;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date));
}
