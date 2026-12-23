// Client-safe public API of the earnings feature (the organizer's money). Never export anything
// from ./server here. Wired so far: the overview's sales, refunds, per-day chart and per-event table
// (our database). Everything else still runs on sample data and is marked Static on screen.
export {
  earningsBalanceResponseSchema,
  type EarningsBalanceDto,
} from "./schemas/earnings-balance.schemas";
export {
  earningsPayoutDetailResponseSchema,
  earningsPayoutsMetaSchema,
  earningsPayoutsQuerySchema,
  earningsPayoutsResponseSchema,
  earningsPayoutsSummaryQuerySchema,
  earningsPayoutsSummaryResponseSchema,
  payoutIdParam,
  PAYOUT_PAGE_SIZES,
  type EarningsPayoutDetailDto,
  type EarningsPayoutsMeta,
  type EarningsPayoutsQuery,
  type EarningsPayoutsSummaryDto,
  type EarningsPayoutsSummaryQuery,
  type PayoutRowDto,
} from "./schemas/earnings-payouts.schemas";
export {
  earningsEventsMetaSchema,
  earningsEventsQuerySchema,
  earningsEventsResponseSchema,
  eventEarningsSchema,
  eventEarningsTotalsSchema,
  EVENT_EARNINGS_PAGE_SIZES,
  type EarningsEventsMeta,
  type EarningsEventsQuery,
  type EventEarningsDto,
  type EventEarningsTotalsDto,
} from "./schemas/earnings-events.schemas";
export {
  earningsOverviewQuerySchema,
  earningsOverviewResponseSchema,
  isOverviewPeriod,
  OVERVIEW_PERIODS,
  type EarningsOverviewDto,
  type EarningsOverviewQuery,
  type OverviewPeriod,
} from "./schemas/earnings-overview.schemas";
export {
  earningsLedgerLineSchema,
  earningsTransactionsMetaSchema,
  earningsTransactionsQuerySchema,
  earningsTransactionsResponseSchema,
  TRANSACTION_LEDGER_TYPES,
  TRANSACTION_PAGE_SIZES,
  type EarningsLedgerLineDto,
  type EarningsTransactionsMeta,
  type EarningsTransactionsQuery,
} from "./schemas/earnings-transactions.schemas";
export { EarningsOverviewScreen } from "./components/EarningsOverviewScreen";
export { EarningsPayoutsScreen } from "./components/EarningsPayoutsScreen";
export { EarningsTransactionsScreen } from "./components/EarningsTransactionsScreen";
export { PayoutDetailScreen } from "./components/PayoutDetailScreen";
// The dialog is shared: the admin's Payouts tab uses it for the platform's own interval.
export { PayoutScheduleDialog } from "./components/PayoutScheduleDialog";
export { PayoutStatusBadge, BalanceBadge } from "./components/StatusBadges";
export { EARNINGS_ROUTES, payoutPath } from "./routes";
export { PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE } from "./utils/earnings-view";
export type { BalanceStatus, PayoutStatus } from "./types/earnings";
