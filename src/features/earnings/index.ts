// Client-safe public API of the earnings feature (the organizer's money). Never export anything
// from ./server here. Wired so far: the overview's sales, refunds, per-day chart and per-event table
// (our database). Everything else still runs on sample data and is marked Static on screen.
export {
  earningsOverviewQuerySchema,
  earningsOverviewResponseSchema,
  OVERVIEW_PERIODS,
  type EarningsOverviewDto,
  type EarningsOverviewQuery,
  type OverviewPeriod,
} from "./schemas/earnings-overview.schemas";
export { EarningsOverviewScreen } from "./components/EarningsOverviewScreen";
export { EarningsPayoutsScreen } from "./components/EarningsPayoutsScreen";
export { EarningsTransactionsScreen } from "./components/EarningsTransactionsScreen";
export { PayoutDetailScreen } from "./components/PayoutDetailScreen";
export { PayoutStatusBadge, BalanceBadge } from "./components/StatusBadges";
export { EARNINGS_ROUTES, payoutPath } from "./routes";
export { PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE } from "./utils/earnings-view";
export type { BalanceStatus, PayoutStatus } from "./types/earnings";
