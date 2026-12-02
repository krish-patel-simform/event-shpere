/** Page paths of the platform-revenue feature (the admin's money), so a route is renamed in one place. */
export const REVENUE_ROUTES = {
  /** The overview: net revenue, balance, fees per day, top organizers, the match with Stripe. */
  overview: "/admin/revenue",
  /** Every payment and refund on the platform, with fee, Stripe cost and net. */
  transactions: "/admin/revenue/transactions",
  /** The transfers from the EventSphere Stripe account to the platform bank. */
  payouts: "/admin/revenue/payouts",
  /** "How the money moves": an example of one payment and one refund. */
  moneyFlow: "/admin/revenue/money-flow",
} as const;
