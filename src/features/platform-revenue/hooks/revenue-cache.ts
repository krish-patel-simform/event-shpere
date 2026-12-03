import type { RevenueRangeQuery } from "../schemas/revenue-overview.schemas";
import type { RevenuePayoutsQuery } from "../schemas/revenue-payouts.schemas";
import type { RevenueTransactionsQuery } from "../schemas/revenue-transactions.schemas";

/** One place for the keys of this feature's server data. The whole query is in each key. */
export const revenueQueryKeys = {
  all: ["platform-revenue"] as const,
  overview: (range: RevenueRangeQuery) =>
    ["platform-revenue", "overview", range] as const,
  stripeSummary: (range: RevenueRangeQuery) =>
    ["platform-revenue", "stripe-summary", range] as const,
  transactions: (query: RevenueTransactionsQuery) =>
    ["platform-revenue", "transactions", query] as const,
  /** The balance does not depend on the range. */
  balance: ["platform-revenue", "balance"] as const,
  payouts: (query: RevenuePayoutsQuery) =>
    ["platform-revenue", "payouts", query] as const,
};
