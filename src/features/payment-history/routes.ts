/** Page paths of the payment-history feature, so a route is renamed in one place. */
export const PAYMENT_HISTORY_ROUTES = {
  /** The buyer's own payments and refunds (roles user and speaker). */
  list: "/payment-history",
} as const;

/** One receipt (a payment's or a refund's) from the buyer's history: /payment-history/[id]. */
export function receiptPath(id: string): string {
  return `${PAYMENT_HISTORY_ROUTES.list}/${id}`;
}
