/** Page paths of the earnings feature (the organizer's money), so a route is renamed in one place. */
export const EARNINGS_ROUTES = {
  /** The overview: balance, sales, earnings per day and per event, recent payouts. */
  overview: "/organizer/earnings",
  /** Every payment and refund, with where its money is. */
  transactions: "/organizer/earnings/transactions",
  /** The bank transfers Stripe made to the organizer. */
  payouts: "/organizer/earnings/payouts",
} as const;

/** One payout and the payments inside it: /organizer/earnings/payouts/[payoutId]. */
export function payoutPath(payoutId: string): string {
  return `${EARNINGS_ROUTES.payouts}/${payoutId}`;
}
