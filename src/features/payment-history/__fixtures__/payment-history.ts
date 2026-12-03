import type {
  PaymentHistoryLineDto,
  PaymentHistoryMeta,
  PaymentHistorySummaryDto,
} from "../schemas/payment-history.schemas";
import type {
  PaymentReceiptDto,
  PaymentReceiptRefundDto,
  RefundReceiptDto,
} from "../schemas/receipt.schemas";

// Builders for tests. Amounts are the design's numbers in cents ($999 ticket + $50 fee).

/** A valid uuid whose last digits are `n`, so a test can say which line it means. */
export const uuid = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const paymentLine = (
  over: Partial<PaymentHistoryLineDto> = {},
): PaymentHistoryLineDto => ({
  id: uuid(1482),
  kind: "payment",
  // 12:52 UTC is 18:22 in India.
  occurredAt: "2026-11-10T12:52:00.000Z",
  title: "Cloud Native Day Bengaluru",
  itemKind: "event_ticket",
  eventTitle: null,
  status: "succeeded",
  amount: 104_900,
  priceAmount: 99_900,
  feeAmount: 5_000,
  refundReason: null,
  refundedAmount: 0,
  refundedAt: null,
  pendingRefundAmount: null,
  failureReason: null,
  ...over,
});

export const refundLine = (
  over: Partial<PaymentHistoryLineDto> = {},
): PaymentHistoryLineDto => ({
  ...paymentLine(),
  id: uuid(264),
  kind: "refund",
  // 04:45 UTC is 10:15 in India.
  occurredAt: "2026-11-26T04:45:00.000Z",
  title: "Rust for Backend Engineers",
  itemKind: "session_seat",
  eventTitle: "Cloud Native Day Bengaluru",
  status: "refund_succeeded",
  amount: 54_900,
  priceAmount: null,
  feeAmount: null,
  refundReason: "user_cancelled",
  refundedAmount: null,
  ...over,
});

export const failedLine = (
  over: Partial<PaymentHistoryLineDto> = {},
): PaymentHistoryLineDto =>
  paymentLine({
    id: uuid(900),
    title: "DevFest Gujarat 2027",
    occurredAt: "2026-11-23T08:36:00.000Z",
    status: "failed",
    amount: 155_000,
    priceAmount: 150_000,
    failureReason: "Your card was declined.",
    ...over,
  });

export const summary = (
  over: Partial<PaymentHistorySummaryDto> = {},
): PaymentHistorySummaryDto => ({
  paidAmount: 749_200,
  paymentCount: 9,
  refundedAmount: 199_900,
  refundCount: 3,
  refundInProgressAmount: 54_900,
  refundInProgressCount: 1,
  failedAttemptCount: 1,
  ...over,
});

export const meta = (
  over: Partial<PaymentHistoryMeta> = {},
): PaymentHistoryMeta => ({
  page: 1,
  pageSize: 10,
  total: 1,
  summary: summary(),
  waiting: [],
  ...over,
});

export const paymentReceipt = (
  over: Partial<PaymentReceiptDto> = {},
): PaymentReceiptDto => ({
  kind: "payment",
  id: uuid(1482),
  status: "paid",
  paidAt: "2026-11-10T12:52:00.000Z",
  billedToName: "Rahul Sharma",
  billedToEmail: "rahul.sharma@example.com",
  card: { brand: "visa", last4: "4242" },
  organizerName: "Cloud Native Community, Bengaluru",
  title: "Cloud Native Day Bengaluru",
  itemKind: "event_ticket",
  eventTitle: null,
  priceAmount: 99_900,
  feeAmount: 5_000,
  totalAmount: 104_900,
  refunds: [],
  ...over,
});

/** One refund on a payment receipt: by default $200 that went back on 3 Nov, price only. */
export const receiptRefund = (
  over: Partial<PaymentReceiptRefundDto> = {},
): PaymentReceiptRefundDto => ({
  id: uuid(211),
  amount: 20_000,
  status: "succeeded",
  // 06:10 UTC is 11:40 in India.
  at: "2026-11-03T06:10:00.000Z",
  includesFee: false,
  ...over,
});

export const refundReceipt = (
  over: Partial<RefundReceiptDto> = {},
): RefundReceiptDto => ({
  kind: "refund",
  id: uuid(187),
  requestedAt: "2026-10-04T04:42:00.000Z",
  // 06:30 UTC is 12:00 in India.
  refundedAt: "2026-10-05T06:30:00.000Z",
  card: { brand: "visa", last4: "4242" },
  reason: "organizer_cancelled",
  title: "Hack Pune 2026",
  itemKind: "event_ticket",
  eventTitle: null,
  originalPaymentId: uuid(1204),
  originalPaidAt: "2026-10-02T11:16:00.000Z",
  originalPriceAmount: 120_000,
  originalFeeAmount: 5_000,
  originalTotalAmount: 125_000,
  priceRefundedAmount: 120_000,
  feeReturnedAmount: 5_000,
  totalRefundedAmount: 125_000,
  ...over,
});
