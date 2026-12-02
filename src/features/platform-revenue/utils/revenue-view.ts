import type { DailyBar } from "@/src/core/charts/daily-bar-option";
import { formatMoney } from "@/src/features/payments";
import { formatCalendarDay, formatDay } from "@/src/core/format/format-india";
import type {
  BalanceStatus,
  PayoutStatus,
  PlatformPayout,
  RevenueDay,
  RevenueTransaction,
} from "../types/revenue";

// What the Platform revenue screens do with the data: the date range and its rules, the chart's
// grouping, and the filters. The filters work on the sample in the browser today; the server will
// apply them when the API exists.

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

/** The longest range the revenue pages accept. */
export const MAX_RANGE_MONTHS = 12;

// ---- Money ---------------------------------------------------------------------------------------

/** "$6,400.00": always two decimals, so the columns line up. Never pass it a negative amount. */
export function formatExact(cents: number): string {
  return formatMoney(cents, { fixed: true });
}

/**
 * "$12.50" or "−$12.50", with a real minus sign. formatMoney is for amounts above zero (it would
 * write a negative amount as "$-13.-50"), so a loss goes through here.
 */
export function formatSigned(cents: number): string {
  return cents < 0 ? `−${formatExact(-cents)}` : formatExact(cents);
}

// ---- The date range ------------------------------------------------------------------------------

export type RangePreset =
  | "today"
  | "7_days"
  | "30_days"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

export const RANGE_LABEL: Record<RangePreset, string> = {
  today: "Today",
  "7_days": "Last 7 days",
  "30_days": "Last 30 days",
  this_month: "This month",
  last_month: "Last month",
  this_year: "This year",
  custom: "Custom range",
};

/** A range of whole days, written "2026-11-30" in India time, both ends included. */
export type DateRange = { from: string; to: string };

/** The India calendar day of a moment, "2026-11-10". */
export function dayKeyOf(iso: string | Date): string {
  const ms = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  return new Date(ms + IST_MS).toISOString().slice(0, 10);
}

/** A day key moved by `days` days. */
function shiftDay(day: string, days: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The range a preset stands for, counted from `now`; null for a custom range (the person types it). */
export function presetRange(preset: RangePreset, now: Date): DateRange | null {
  const today = dayKeyOf(now);
  const [year, month] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "7_days":
      return { from: shiftDay(today, -6), to: today };
    case "30_days":
      return { from: shiftDay(today, -29), to: today };
    case "this_month":
      return { from: `${year}-${pad(month)}-01`, to: today };
    case "last_month": {
      const lastMonthEnd = shiftDay(`${year}-${pad(month)}-01`, -1);
      return { from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd };
    }
    case "this_year":
      return { from: `${year}-01-01`, to: today };
    case "custom":
      return null;
  }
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

export type RangeCheck = { ok: true } | { ok: false; message: string };

/**
 * Is this range acceptable? It must be complete, start on or before its end, and be no longer than
 * 12 months. The messages are the ones on the design board.
 */
export function validateRange(range: DateRange): RangeCheck {
  if (!range.from || !range.to) {
    return { ok: false, message: "Pick both a start and an end date." };
  }
  if (range.from > range.to) {
    return {
      ok: false,
      message: `The start date is after the end date. Pick a start date on or before ${formatDay(`${range.to}T12:00:00.000Z`)}.`,
    };
  }
  const months = monthsBetween(range);
  if (months > MAX_RANGE_MONTHS) {
    return {
      ok: false,
      message: `Pick a range of ${MAX_RANGE_MONTHS} months or less. This one is ${months} months.`,
    };
  }
  return { ok: true };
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

/** "1 – 30 Nov 2026", "5 Oct – 3 Nov 2026" or "1 Dec 2026" for one day. */
export function formatRange(range: DateRange): string {
  const noon = (day: string) => `${day}T12:00:00.000Z`;
  if (range.from === range.to) return formatDay(noon(range.from));
  const [fromYear, fromMonth] = range.from.split("-");
  const [toYear, toMonth] = range.to.split("-");
  const from = formatDay(noon(range.from));
  const to = formatDay(noon(range.to));
  if (fromYear === toYear && fromMonth === toMonth) {
    return `${from.split(" ")[0]} – ${to}`;
  }
  if (fromYear === toYear) {
    return `${from.split(" ").slice(0, 2).join(" ")} – ${to}`;
  }
  return `${from} – ${to}`;
}

/** How the chart groups a range: a bar per day up to 31 days, per week up to 120 days, then per month. */
export function groupByOf(range: DateRange): "day" | "week" | "month" {
  const days = daysIn(range);
  if (days <= 31) return "day";
  if (days <= 120) return "week";
  return "month";
}

// ---- The chart -----------------------------------------------------------------------------------

/** The fee days as chart bars, oldest first. */
export function toFeeBars(days: readonly RevenueDay[]): DailyBar[] {
  return days.map((day) => ({
    key: day.date,
    label: formatCalendarDay(day.date),
    count: day.count,
    amount: day.feesCents,
  }));
}

export function sumOfFees(days: readonly RevenueDay[]): number {
  return days.reduce((sum, day) => sum + day.feesCents, 0);
}

// ---- Filters (the person's choices; the server will apply them) ----------------------------------

export type TransactionFilters = {
  search: string;
  type: "all" | "payment" | "refund";
  /** An organizer's id, or "all". */
  organizer: string;
  paidOut: "all" | BalanceStatus;
  range: DateRange;
};

export const DEFAULT_RANGE: DateRange = {
  from: "2026-11-01",
  to: "2026-11-30",
};

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = {
  search: "",
  type: "all",
  organizer: "all",
  paidOut: "all",
  range: DEFAULT_RANGE,
};

export type PayoutFilters = {
  status: "all" | PayoutStatus;
  range: DateRange;
};

export const DEFAULT_PAYOUT_FILTERS: PayoutFilters = {
  status: "all",
  range: DEFAULT_RANGE,
};

function inRange(iso: string, range: DateRange): boolean {
  const day = dayKeyOf(iso);
  return day >= range.from && day <= range.to;
}

export function hasActiveTransactionFilters(
  filters: TransactionFilters,
): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.type !== "all" ||
    filters.organizer !== "all" ||
    filters.paidOut !== "all"
  );
}

export function filterTransactions(
  rows: readonly RevenueTransaction[],
  filters: TransactionFilters,
): RevenueTransaction[] {
  const query = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.type !== "all" && row.kind !== filters.type) return false;
    if (filters.organizer !== "all" && row.organizerId !== filters.organizer)
      return false;
    if (filters.paidOut !== "all" && row.paidOut !== filters.paidOut)
      return false;
    if (!inRange(row.occurredAt, filters.range)) return false;
    if (query) {
      const haystack =
        `${row.buyer} ${row.title} ${row.eventTitle} ${row.organizerName}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterPayouts(
  rows: readonly PlatformPayout[],
  filters: PayoutFilters,
): PlatformPayout[] {
  return rows.filter(
    (row) =>
      (filters.status === "all" || row.status === filters.status) &&
      inRange(row.sentAt, filters.range),
  );
}

/** The sentence under "No transactions match", naming what was asked for. */
export function describeTransactionFilters(
  filters: TransactionFilters,
  organizerName: string | null,
): string {
  const parts: string[] = [];
  if (filters.search.trim()) parts.push(`“${filters.search.trim()}”`);
  if (filters.type !== "all") parts.push(`${filters.type}s`);
  if (organizerName) parts.push(organizerName);
  if (filters.paidOut !== "all")
    parts.push(`paid out: ${filters.paidOut.replace("_", " ")}`);
  return parts.length > 0
    ? `Nothing found for ${parts.join(", ")} in this date range.`
    : "Nothing found in this date range.";
}

/** Page of rows; pages start at 1. */
export function pageOf<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): T[] {
  return rows.slice((page - 1) * pageSize, page * pageSize);
}
