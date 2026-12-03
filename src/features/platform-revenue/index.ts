// Client-safe public API of the platform-revenue feature (the admin's money). Never export anything
// from ./server here. Wired: the overview's fees, volume, per-day chart, top organizers (the top 3)
// and fee change from our database; and from Stripe: the platform balance, the payouts, the
// Transactions tab (the platform's own ledger, with Stripe's cursor paging), and Stripe's cost, the
// net revenue (the summary). Each figure says on screen where it comes from.
export { MoneyFlowView } from "./components/MoneyFlowView";
export { RevenueOverviewScreen } from "./components/RevenueOverviewScreen";
export { RevenuePayoutsScreen } from "./components/RevenuePayoutsScreen";
export { RevenueTransactionsScreen } from "./components/RevenueTransactionsScreen";
export { REVENUE_ROUTES } from "./routes";
export {
  revenueOverviewResponseSchema,
  revenueRangeQuerySchema,
  type RevenueOverviewDto,
  type RevenueRangeQuery,
} from "./schemas/revenue-overview.schemas";
export {
  REVENUE_LEDGER_TYPES,
  REVENUE_PAGE_SIZES,
  revenueLedgerLineSchema,
  revenueTransactionsMetaSchema,
  revenueTransactionsQuerySchema,
  revenueTransactionsResponseSchema,
  type RevenueLedgerLineDto,
  type RevenueTransactionsMeta,
  type RevenueTransactionsQuery,
} from "./schemas/revenue-transactions.schemas";
export {
  revenueStripeSummaryResponseSchema,
  type RevenueStripeSummaryDto,
} from "./schemas/revenue-stripe-summary.schemas";
export {
  revenueBalanceResponseSchema,
  revenuePayoutsMetaSchema,
  revenuePayoutsQuerySchema,
  revenuePayoutsResponseSchema,
  type PlatformPayoutDto,
  type RevenueBalanceDto,
  type RevenuePayoutsMeta,
  type RevenuePayoutsQuery,
} from "./schemas/revenue-payouts.schemas";
