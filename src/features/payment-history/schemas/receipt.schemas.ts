import { z } from "zod";
import { historyItemKinds, refundReasons } from "./payment-history.schemas";

// One receipt: GET /api/me/receipts/[id]. The id is a payment's or a refund's own id (our id) and
// is the receipt number. The card comes from the payment's Stripe PaymentIntent, read when the
// receipt is opened; it is null when Stripe cannot be asked, and the receipt is shown without a
// card line. No Stripe id appears. Only the receipt carries a card: the history list never does.

export const receiptIdParam = z.object({ id: z.uuid() });

/** Stripe's word for the brand ("visa") and the last four digits: nothing else about the card. */
export const receiptCardSchema = z.object({
  brand: z.string().min(1),
  last4: z.string().regex(/^\d{4}$/),
});
export type ReceiptCardDto = z.infer<typeof receiptCardSchema>;

const itemFields = {
  title: z.string().min(1),
  itemKind: z.enum(historyItemKinds),
  /** For a session seat: the event it belongs to. */
  eventTitle: z.string().nullable(),
};

/** One refund as the payment's receipt lists it. */
export const paymentReceiptRefundSchema = z.object({
  /** The refund's own id: its receipt number. */
  id: z.uuid(),
  amount: z.number().int().min(1),
  /** succeeded: the money went back. pending: asked for, the bank has not confirmed it yet. */
  status: z.enum(["succeeded", "pending"]),
  /** When it went back, or for a pending refund when it was asked for. */
  at: z.iso.datetime(),
  /** Whether the platform fee went back with it (a full refund), or only the price. */
  includesFee: z.boolean(),
});
export type PaymentReceiptRefundDto = z.infer<
  typeof paymentReceiptRefundSchema
>;

export const paymentReceiptSchema = z.object({
  kind: z.literal("payment"),
  /** The receipt number. */
  id: z.uuid(),
  /** Paid in full, part of it refunded, or all of it refunded. The receipt stays valid. */
  status: z.enum(["paid", "partially_refunded", "refunded"]),
  paidAt: z.iso.datetime(),
  billedToName: z.string().min(1),
  billedToEmail: z.string().min(1),
  card: receiptCardSchema.nullable(),
  organizerName: z.string().min(1),
  ...itemFields,
  priceAmount: z.number().int().min(0),
  feeAmount: z.number().int().min(0),
  totalAmount: z.number().int().min(0),
  /**
   * The refunds of this payment that went back or are on their way, oldest first. A refund the bank
   * refused is not listed (nothing went back). Each has its own receipt once it has succeeded.
   */
  refunds: z.array(paymentReceiptRefundSchema),
});
export type PaymentReceiptDto = z.infer<typeof paymentReceiptSchema>;

export const refundReceiptSchema = z.object({
  kind: z.literal("refund"),
  /** The refund number. */
  id: z.uuid(),
  /** When the refund was asked for, and when the money went back. */
  requestedAt: z.iso.datetime(),
  refundedAt: z.iso.datetime(),
  card: receiptCardSchema.nullable(),
  reason: z.enum(refundReasons),
  ...itemFields,
  /** The payment this refund belongs to: its id is that payment's receipt number. */
  originalPaymentId: z.uuid(),
  originalPaidAt: z.iso.datetime(),
  /** What the original payment was made of: the price, the platform fee and the total of both. */
  originalPriceAmount: z.number().int().min(0),
  originalFeeAmount: z.number().int().min(0),
  originalTotalAmount: z.number().int().min(1),
  /** The ticket or seat price that went back, and the platform fee that went back (0 when kept). */
  priceRefundedAmount: z.number().int().min(0),
  feeReturnedAmount: z.number().int().min(0),
  totalRefundedAmount: z.number().int().min(1),
});
export type RefundReceiptDto = z.infer<typeof refundReceiptSchema>;

export const receiptResponseSchema = z.discriminatedUnion("kind", [
  paymentReceiptSchema,
  refundReceiptSchema,
]);
export type ReceiptDto = z.infer<typeof receiptResponseSchema>;
