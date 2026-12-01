import { z } from "zod";

// "Payment history" (REG-7): GET /api/me/payment-history lists the signed-in buyer's payments and
// refunds, one line each. Money is whole cents. A line's id is the payment's or the refund's own id
// and doubles as the receipt number (our id, never a Stripe one). No Stripe id, user id or card
// appears on a line.

export const HISTORY_PAGE_SIZES = [10, 25, 50] as const;

export const historyActivities = ["all", "payments", "refunds"] as const;
export const historyStatusFilters = [
  "all",
  "succeeded",
  "partially_refunded",
  "refunded",
  "refund_in_progress",
  "failed",
] as const;
export const historyItemFilters = [
  "all",
  "event_ticket",
  "session_seat",
] as const;
export const historyPeriods = [
  "12_months",
  "30_days",
  "this_year",
  "custom",
] as const;

const optionalDay = z.iso.date("Use a date like 2026-11-10").optional();

export const paymentHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine(
        (size) => HISTORY_PAGE_SIZES.some((allowed) => allowed === size),
        { message: "Page size must be 10, 25 or 50" },
      )
      .default(10),
    // Matches the title, the event's title or the receipt number (contains, ignoring case).
    search: z.string().trim().max(100).optional(),
    activity: z.enum(historyActivities).default("all"),
    status: z.enum(historyStatusFilters).default("all"),
    item: z.enum(historyItemFilters).default("all"),
    period: z.enum(historyPeriods).default("12_months"),
    // Only for period "custom": days in India time, both ends included, either may be left open.
    from: optionalDay,
    to: optionalDay,
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: "From must not be after To",
    path: ["to"],
  });
export type PaymentHistoryQuery = z.infer<typeof paymentHistoryQuerySchema>;

/**
 * What the buyer reads in the Status column.
 * - Payment lines: succeeded, partially_refunded, refunded, refund_in_progress (a refund was
 *   asked for and Stripe has not confirmed it), failed (a declined card: never charged).
 * - Refund lines: refund_processing, refund_succeeded, refund_failed (the bank refused it).
 */
export const historyLineStatuses = [
  "succeeded",
  "partially_refunded",
  "refunded",
  "refund_in_progress",
  "failed",
  "refund_processing",
  "refund_succeeded",
  "refund_failed",
] as const;
export type HistoryLineStatus = (typeof historyLineStatuses)[number];

export const historyItemKinds = ["event_ticket", "session_seat"] as const;
export type HistoryItemKind = (typeof historyItemKinds)[number];

export const refundReasons = [
  "user_cancelled",
  "organizer_cancelled",
  "seat_unavailable",
  "duplicate_payment",
] as const;
export type HistoryRefundReason = (typeof refundReasons)[number];

/** A payment is one line; every refund of it is its own line. */
export const paymentHistoryLineSchema = z.object({
  /** The payment's id, or the refund's id: also the receipt number. */
  id: z.uuid(),
  kind: z.enum(["payment", "refund"]),
  /** When the money was received or went back; for a failed attempt, when it failed. */
  occurredAt: z.iso.datetime(),
  /** The event or session the money is for. */
  title: z.string().min(1),
  itemKind: z.enum(historyItemKinds),
  /** For a session seat: the event it belongs to. */
  eventTitle: z.string().nullable(),
  status: z.enum(historyLineStatuses),
  /** The whole payment, or for a refund line what went back. */
  amount: z.number().int().min(0),
  /** Payment lines: the price and the platform fee inside the total. Null on refund lines. */
  priceAmount: z.number().int().min(0).nullable(),
  feeAmount: z.number().int().min(0).nullable(),
  /** Refund lines: why the money went back. */
  refundReason: z.enum(refundReasons).nullable(),
  /** Payment lines: how much went back so far, and when the last refund landed. */
  refundedAmount: z.number().int().min(0).nullable(),
  refundedAt: z.iso.datetime().nullable(),
  /** Payment lines: a refund that is on its way, if any. */
  pendingRefundAmount: z.number().int().min(0).nullable(),
  /** Failed attempts: the message the buyer already saw at checkout ("Your card was declined"). */
  failureReason: z.string().nullable(),
});
export type PaymentHistoryLineDto = z.infer<typeof paymentHistoryLineSchema>;

export const paymentHistoryResponseSchema = z.array(paymentHistoryLineSchema);

/** The three figures at the top: the last 12 months, whatever the filters say. */
export const paymentHistorySummarySchema = z.object({
  paidAmount: z.number().int().min(0),
  paymentCount: z.number().int().min(0),
  refundedAmount: z.number().int().min(0),
  refundCount: z.number().int().min(0),
  refundInProgressAmount: z.number().int().min(0),
  refundInProgressCount: z.number().int().min(0),
  /** Declined attempts: counted, never summed (nothing was charged). */
  failedAttemptCount: z.number().int().min(0),
});
export type PaymentHistorySummaryDto = z.infer<
  typeof paymentHistorySummarySchema
>;

/** A payment still waiting for the buyer: the seat is held, nothing was charged. */
export const waitingPaymentSchema = z.object({
  paymentId: z.uuid(),
  title: z.string().min(1),
  /** The event's slug, which the checkout address needs. */
  eventSlug: z.string().min(1),
  holdEndsAt: z.iso.datetime(),
});
export type WaitingPaymentDto = z.infer<typeof waitingPaymentSchema>;

export const paymentHistoryMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  /** All lines matching the filters, not just this page. */
  total: z.number().int().min(0),
  summary: paymentHistorySummarySchema,
  waiting: z.array(waitingPaymentSchema),
});
export type PaymentHistoryMeta = z.infer<typeof paymentHistoryMetaSchema>;
