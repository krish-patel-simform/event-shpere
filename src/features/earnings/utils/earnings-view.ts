import type { DailyBar } from "@/src/core/charts/daily-bar-option";
import {
  formatCalendarDay,
  formatShortDay,
  formatWeekdayDay,
} from "@/src/core/format/format-india";
import type {
  BalanceStatus,
  EarningsDay,
  PayoutRow,
  PayoutStatus,
  TransactionRow,
} from "../types/earnings";

// What the Earnings screens do with the data: the words, the tones of the badges, the dates, and
// the filters. The filters work on the sample in the browser today; the server will apply them
// when the API exists.

export type BadgeTone = "success" | "warning" | "danger" | "neutral" | "brand";

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  pending: "Pending",
  in_transit: "In transit",
  paid: "Paid",
  failed: "Failed",
  canceled: "Canceled",
};

export const PAYOUT_STATUS_TONE: Record<PayoutStatus, BadgeTone> = {
  pending: "neutral",
  in_transit: "brand",
  paid: "success",
  failed: "danger",
  canceled: "neutral",
};

export const BALANCE_LABEL: Record<BalanceStatus, string> = {
  pending: "Pending",
  available: "Available",
  paid_out: "Paid out",
};

export const BALANCE_TONE: Record<BalanceStatus, BadgeTone> = {
  pending: "warning",
  available: "brand",
  paid_out: "success",
};

export type Period =
  "7_days" | "30_days" | "90_days" | "this_year" | "all_time" | "custom";

export const PERIOD_LABEL: Record<Period, string> = {
  "7_days": "Last 7 days",
  "30_days": "Last 30 days",
  "90_days": "Last 90 days",
  this_year: "This year",
  all_time: "All time",
  custom: "Custom range…",
};

/** "last 30 days" for a sentence, or "this year", "all time". */
export function periodPhrase(period: Period): string {
  return period === "custom"
    ? "the chosen dates"
    : PERIOD_LABEL[period].toLowerCase();
}

// ---- Dates ---------------------------------------------------------------------------------------

// The formatters live in core (the admin's revenue screens use the same ones); re-exported here so
// this feature's components keep one import.
export {
  formatCalendarDay,
  formatDay,
  formatDayTime,
  formatLongDay,
  formatShortDay,
  formatTime,
  formatWeekdayDay,
} from "@/src/core/format/format-india";

/** "Sent 27 Nov · Arrives Wed 2 Dec", "Sent 20 Nov · Arrived 25 Nov", "Sent 13 Nov · Returned to your balance". */
export function payoutTiming(row: PayoutRow): string {
  const sent = `Sent ${formatShortDay(row.sentAt)}`;
  if (row.status === "failed" || row.status === "canceled") {
    return `${sent} · Returned to your balance`;
  }
  if (!row.arrivesAt) return sent;
  return row.status === "paid"
    ? `${sent} · Arrived ${formatShortDay(row.arrivesAt)}`
    : `${sent} · Arrives ${formatWeekdayDay(row.arrivesAt)}`;
}

// ---- The per-day chart ---------------------------------------------------------------------------

/** The days as chart bars, oldest first. */
export function toDailyBars(days: readonly EarningsDay[]): DailyBar[] {
  return days.map((day) => ({
    key: day.date,
    label: formatCalendarDay(day.date),
    count: day.count,
    amount: day.amountCents,
  }));
}

export function sumOfDays(days: readonly EarningsDay[]): number {
  return days.reduce((sum, day) => sum + day.amountCents, 0);
}

// ---- Filters (the person's choices; the server will apply them) ----------------------------------

export type TransactionFilters = {
  search: string;
  type: "all" | "payment" | "refund";
  balance: "all" | BalanceStatus;
  /** An event's title, or "all". */
  event: string;
  period: Period;
};

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = {
  search: "",
  type: "all",
  balance: "all",
  event: "all",
  period: "30_days",
};

export type PayoutFilters = {
  status: "all" | PayoutStatus;
  period: Period;
};

export const DEFAULT_PAYOUT_FILTERS: PayoutFilters = {
  status: "all",
  period: "all_time",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The first moment of a period, or null for "all time" and a custom range (not applied yet). */
function periodStart(period: Period, now: Date): Date | null {
  switch (period) {
    case "7_days":
      return new Date(now.getTime() - 7 * DAY_MS);
    case "30_days":
      return new Date(now.getTime() - 30 * DAY_MS);
    case "90_days":
      return new Date(now.getTime() - 90 * DAY_MS);
    case "this_year": {
      const year = new Date(
        now.getTime() + 5.5 * 60 * 60 * 1000,
      ).getUTCFullYear();
      return new Date(`${year}-01-01T00:00:00+05:30`);
    }
    case "all_time":
    case "custom":
      return null;
  }
}

export function hasActiveTransactionFilters(
  filters: TransactionFilters,
): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.type !== "all" ||
    filters.balance !== "all" ||
    filters.event !== "all" ||
    filters.period !== DEFAULT_TRANSACTION_FILTERS.period
  );
}

export function filterTransactions(
  rows: readonly TransactionRow[],
  filters: TransactionFilters,
  now: Date,
): TransactionRow[] {
  const query = filters.search.trim().toLowerCase();
  const start = periodStart(filters.period, now);
  return rows.filter((row) => {
    if (filters.type !== "all" && row.kind !== filters.type) return false;
    if (filters.balance !== "all" && row.balance !== filters.balance)
      return false;
    if (filters.event !== "all" && row.eventTitle !== filters.event)
      return false;
    if (start && new Date(row.occurredAt) < start) return false;
    if (query) {
      const haystack =
        `${row.who} ${row.title} ${row.eventTitle}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterPayouts(
  rows: readonly PayoutRow[],
  filters: PayoutFilters,
  now: Date,
): PayoutRow[] {
  const start = periodStart(filters.period, now);
  return rows.filter((row) => {
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (start && new Date(row.sentAt) < start) return false;
    return true;
  });
}

/** The sentence under "No transactions match", naming what was asked for. */
export function describeTransactionFilters(
  filters: TransactionFilters,
): string {
  const parts: string[] = [];
  if (filters.search.trim()) parts.push(`“${filters.search.trim()}”`);
  if (filters.type !== "all") parts.push(`${filters.type}s`);
  if (filters.balance !== "all")
    parts.push(`balance ${BALANCE_LABEL[filters.balance].toLowerCase()}`);
  if (filters.event !== "all") parts.push(filters.event);
  return parts.length > 0
    ? `Nothing found for ${parts.join(", ")} in ${periodPhrase(filters.period)}.`
    : `Nothing found in ${periodPhrase(filters.period)}.`;
}

/** Page of rows; pages start at 1. */
export function pageOf<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): T[] {
  return rows.slice((page - 1) * pageSize, page * pageSize);
}
