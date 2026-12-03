/**
 * How much of a refund was the platform fee: whatever went back beyond the price, never more than
 * the fee. A refund that stays within the price (a buyer's own cancel) returns no fee. The rest is
 * the price. Used by the buyer's receipts (payment-history) and by the organizer's earnings, so
 * both read a refund the same way: the organizer only ever sees the price part.
 */
export function splitRefund(
  refundAmount: number,
  itemAmount: number,
  feeAmount: number,
): { priceRefunded: number; feeReturned: number } {
  const feeReturned = Math.min(
    Math.max(refundAmount - itemAmount, 0),
    feeAmount,
  );
  return { priceRefunded: refundAmount - feeReturned, feeReturned };
}
