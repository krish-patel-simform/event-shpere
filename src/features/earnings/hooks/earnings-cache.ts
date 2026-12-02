import type { OverviewPeriod } from "../schemas/earnings-overview.schemas";
import type { EarningsTransactionsQuery } from "../schemas/earnings-transactions.schemas";
import type {
  EarningsPayoutsQuery,
  EarningsPayoutsSummaryQuery,
} from "../schemas/earnings-payouts.schemas";

/** One place for the keys of this feature's server data. */
export const earningsQueryKeys = {
  all: ["earnings"] as const,
  /** The period is in the key: a new period is a new read. */
  overview: (period: OverviewPeriod) =>
    ["earnings", "overview", period] as const,
  /** The balance does not depend on a period. */
  balance: ["earnings", "balance"] as const,
  /** The whole query is in the key: a new filter or page is a new read. */
  payouts: (query: EarningsPayoutsQuery) =>
    ["earnings", "payouts", "list", query] as const,
  payoutsSummary: (query: EarningsPayoutsSummaryQuery) =>
    ["earnings", "payouts", "summary", query] as const,
  payout: (payoutId: string) =>
    ["earnings", "payouts", "one", payoutId] as const,
  /** The whole query, cursor included, is in the key: each page is its own read. */
  transactions: (query: EarningsTransactionsQuery) =>
    ["earnings", "transactions", query] as const,
};
