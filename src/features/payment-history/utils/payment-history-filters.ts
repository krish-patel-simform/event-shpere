import type {
  HistoryLineStatus,
  PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";

// Pure rules the history query is built from, kept out of the SQL so they are tested alone (no
// database needed). Nothing here touches the database or Stripe.

/** India is UTC+5:30 all year (no daylight saving), so a day boundary is a fixed offset. */
const IST_OFFSET = "+05:30";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * The line statuses a Status filter stands for. A refund line counts as its own kind of status:
 * "Refunded" also finds refunds that landed, "Refund in progress" refunds still processing and
 * "Failed" refunds the bank refused. null = no filter.
 */
export function lineStatusesFor(
  status: PaymentHistoryQuery["status"],
): HistoryLineStatus[] | null {
  switch (status) {
    case "all":
      return null;
    case "succeeded":
      return ["succeeded"];
    case "partially_refunded":
      return ["partially_refunded"];
    case "refunded":
      return ["refunded", "refund_succeeded"];
    case "refund_in_progress":
      return ["refund_in_progress", "refund_processing"];
    case "failed":
      return ["failed", "refund_failed"];
  }
}

/** The first moment of the last 12 months, which the summary figures always use. */
export function twelveMonthsBefore(now: Date): Date {
  const start = new Date(now);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  return start;
}

/**
 * The time window of a period: `start` and `end` are null when that side is open. "This year"
 * starts on 1 January as the clock in India shows it, so 31 Dec evening UTC is already next year.
 * A custom range includes both of its days, in India time.
 */
export function periodRange(
  query: Pick<PaymentHistoryQuery, "period" | "from" | "to">,
  now: Date,
): { start: Date | null; end: Date | null } {
  switch (query.period) {
    case "30_days":
      return {
        start: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        end: null,
      };
    case "12_months":
      return { start: twelveMonthsBefore(now), end: null };
    case "this_year": {
      const indiaYear = new Date(
        now.getTime() + IST_OFFSET_MS,
      ).getUTCFullYear();
      return {
        start: new Date(`${indiaYear}-01-01T00:00:00${IST_OFFSET}`),
        end: null,
      };
    }
    case "custom":
      return {
        start: query.from
          ? new Date(`${query.from}T00:00:00${IST_OFFSET}`)
          : null,
        end: query.to
          ? new Date(`${query.to}T23:59:59.999${IST_OFFSET}`)
          : null,
      };
  }
}

/**
 * Search text as a LIKE pattern that matches it literally: `%`, `_` and `\` in what the person
 * typed are escaped, so searching for "%" finds a "%" and not everything.
 */
export function containsPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
