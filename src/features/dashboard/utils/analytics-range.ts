import { addDays, dayKey, dayStart } from "@/src/core/format/india-day";
import {
  ANALYTICS_DEFAULT_RANGE_DAYS,
  type AnalyticsRangeQuery,
} from "../schemas/organizer-analytics.schemas";

/** The range of an analytics request, as IST day keys and as the instants the database compares. */
export type ResolvedAnalyticsRange = {
  /** First day, included, "2026-12-01". */
  from: string;
  /** Last day, included. */
  to: string;
  /** Midnight (IST) that starts `from`: the database reads `>= fromAt`. */
  fromAt: Date;
  /** Midnight (IST) that starts the day AFTER `to`: the database reads `< toAt`. */
  toAt: Date;
};

/**
 * The range a request asked for. Nothing asked = the last ANALYTICS_DEFAULT_RANGE_DAYS days
 * ending today (IST), so "today" counts as soon as it begins. The query was already checked
 * (both ends or neither, in order, not too long).
 */
export function resolveAnalyticsRange(
  query: AnalyticsRangeQuery,
  now: Date,
): ResolvedAnalyticsRange {
  const to = query.to ?? dayKey(now.toISOString());
  const from = query.from ?? addDays(to, -(ANALYTICS_DEFAULT_RANGE_DAYS - 1));
  return {
    from,
    to,
    fromAt: new Date(dayStart(from)),
    toAt: new Date(dayStart(addDays(to, 1))),
  };
}

/** Every day from `from` to `to`, both included, oldest first. */
export function daysInRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
