import {
  HISTORY_PAGE_SIZES,
  type HistoryItemKind,
  type HistoryLineStatus,
  type HistoryRefundReason,
  type PaymentHistoryLineDto,
  type PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";

// What the screen does with a line: the words, the tone of a badge, the filter state and the page
// buttons. The filtering and the paging themselves happen on the server.

/** The time zone every date on these screens is shown in (the events are in India). */
export const HISTORY_TIME_ZONE = "Asia/Kolkata";

export const PAGE_SIZES = HISTORY_PAGE_SIZES;

export const STATUS_LABEL: Record<HistoryLineStatus, string> = {
  succeeded: "Succeeded",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  refund_in_progress: "Refund in progress",
  failed: "Failed",
  refund_processing: "Refund processing",
  refund_succeeded: "Refund succeeded",
  refund_failed: "Refund failed",
};

export const STATUS_TONE: Record<
  HistoryLineStatus,
  "success" | "warning" | "danger" | "neutral" | "brand"
> = {
  succeeded: "success",
  partially_refunded: "brand",
  refunded: "neutral",
  refund_in_progress: "warning",
  failed: "danger",
  refund_processing: "warning",
  refund_succeeded: "success",
  refund_failed: "danger",
};

export const ITEM_LABEL: Record<HistoryItemKind, string> = {
  event_ticket: "Event ticket",
  session_seat: "Session seat",
};

/** Why money went back, in the buyer's words. A cancel by the organiser names what was cancelled. */
export function refundReasonLabel(
  reason: HistoryRefundReason,
  itemKind: HistoryItemKind,
): string {
  switch (reason) {
    case "user_cancelled":
      return "Cancelled by you";
    case "organizer_cancelled":
      return itemKind === "session_seat"
        ? "Session cancelled by the organiser"
        : "Event cancelled by the organiser";
    case "seat_unavailable":
      return "The seat was no longer available";
    case "duplicate_payment":
      return "Duplicate payment";
  }
}

// ---- Filters (the person's choices; the server applies them) -------------------------------------

export type ActivityFilter = PaymentHistoryQuery["activity"];
export type StatusFilter = PaymentHistoryQuery["status"];
export type ItemFilter = PaymentHistoryQuery["item"];
export type PeriodFilter = PaymentHistoryQuery["period"];

export type HistoryFilters = {
  search: string;
  activity: ActivityFilter;
  status: StatusFilter;
  item: ItemFilter;
  period: PeriodFilter;
  /** Custom range, "YYYY-MM-DD" in India time; empty = open. */
  from: string;
  to: string;
};

export const DEFAULT_FILTERS: HistoryFilters = {
  search: "",
  activity: "all",
  status: "all",
  item: "all",
  period: "12_months",
  from: "",
  to: "",
};

export function hasActiveFilters(filters: HistoryFilters): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.activity !== "all" ||
    filters.status !== "all" ||
    filters.item !== "all" ||
    filters.period !== DEFAULT_FILTERS.period
  );
}

/** The request for one page: the filters as the API's query (empty fields are left out). */
export function toQuery(
  filters: HistoryFilters,
  page: number,
  pageSize: number,
): PaymentHistoryQuery {
  const custom = filters.period === "custom";
  return {
    page,
    pageSize,
    search: filters.search.trim() || undefined,
    activity: filters.activity,
    status: filters.status,
    item: filters.item,
    period: filters.period,
    from: custom && filters.from ? filters.from : undefined,
    to: custom && filters.to ? filters.to : undefined,
  };
}

/** The sentence under "No payments match", naming what the person asked for. */
export function describeFilters(filters: HistoryFilters): string {
  const parts: string[] = [];
  if (filters.search.trim()) parts.push(`“${filters.search.trim()}”`);
  if (filters.status !== "all") {
    parts.push(`status ${STATUS_LABEL[filters.status]}`);
  }
  if (filters.activity !== "all") parts.push(filters.activity);
  if (filters.item !== "all") {
    parts.push(`${ITEM_LABEL[filters.item].toLowerCase()}s`);
  }
  return parts.length > 0
    ? `Nothing found for ${parts.join(", ")} in this period.`
    : "Nothing found in this period.";
}

// ---- Pages ---------------------------------------------------------------------------------------

export function pageCountOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * The page buttons: every page when there are few, otherwise the first, the last and the pages
 * around the current one, with "gap" where pages are skipped. `[1, "gap", 4, 5, 6, "gap", 12]`.
 */
export function pageNumbers(
  page: number,
  pageCount: number,
): (number | "gap")[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);
  const result: (number | "gap")[] = [];
  pages.forEach((n, index) => {
    const before = pages[index - 1];
    if (before !== undefined && n - before > 1) result.push("gap");
    result.push(n);
  });
  return result;
}

/**
 * Can the buyer open a receipt for this line?
 * - "available": a payment that went through (also one that was refunded later: the receipt stays
 *   valid, and one with a refund on its way) and a refund that Stripe confirmed.
 * - "after_refund": a refund still on its way, whose receipt does not exist yet.
 * - "none": a failed attempt was never charged, and a refund the bank refused never happened.
 */
export function receiptAvailability(
  line: Pick<PaymentHistoryLineDto, "status">,
): "available" | "after_refund" | "none" {
  switch (line.status) {
    case "failed":
    case "refund_failed":
      return "none";
    case "refund_processing":
      return "after_refund";
    default:
      return "available";
  }
}
