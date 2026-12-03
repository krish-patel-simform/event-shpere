// Calls to the platform-revenue API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. Admin only: the server checks PAYMENT_VIEW_ALL.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  revenueOverviewResponseSchema,
  type RevenueOverviewDto,
  type RevenueRangeQuery,
} from "../schemas/revenue-overview.schemas";
import {
  revenueBalanceResponseSchema,
  revenuePayoutsMetaSchema,
  revenuePayoutsResponseSchema,
  type PlatformPayoutDto,
  type RevenueBalanceDto,
  type RevenuePayoutsMeta,
  type RevenuePayoutsQuery,
} from "../schemas/revenue-payouts.schemas";
import {
  revenueStripeSummaryResponseSchema,
  type RevenueStripeSummaryDto,
} from "../schemas/revenue-stripe-summary.schemas";
import {
  revenueTransactionsMetaSchema,
  revenueTransactionsResponseSchema,
  type RevenueLedgerLineDto,
  type RevenueTransactionsMeta,
  type RevenueTransactionsQuery,
} from "../schemas/revenue-transactions.schemas";

const BASE_URL = "/admin/revenue";

export const revenueApiService = {
  /** Fees, volume, per-day chart, top organizers and fee change for a range, from our records. */
  getOverview(range: RevenueRangeQuery): Promise<RevenueOverviewDto> {
    return apiRequest(
      {
        method: "GET",
        url: `${BASE_URL}/overview`,
        params: { from: range.from, to: range.to },
      },
      revenueOverviewResponseSchema,
    );
  },

  /**
   * One page of the platform's Stripe ledger. Stripe pages by cursor: `after` (older lines) or
   * `before` (newer lines) is a line id taken from the previous answer's meta. Only what is set
   * goes into the URL.
   */
  listTransactions(query: RevenueTransactionsQuery): Promise<{
    items: RevenueLedgerLineDto[];
    meta: RevenueTransactionsMeta;
  }> {
    return apiRequestPage(
      {
        method: "GET",
        url: `${BASE_URL}/transactions`,
        params: {
          from: query.from,
          to: query.to,
          pageSize: query.pageSize,
          type: query.type,
          after: query.after || undefined,
          before: query.before || undefined,
        },
      },
      revenueTransactionsResponseSchema,
      revenueTransactionsMetaSchema,
    );
  },

  /** What Stripe says the platform earned in a range: fees, Stripe's cost and the net. */
  getStripeSummary(range: RevenueRangeQuery): Promise<RevenueStripeSummaryDto> {
    return apiRequest(
      {
        method: "GET",
        url: `${BASE_URL}/stripe-summary`,
        params: { from: range.from, to: range.to },
      },
      revenueStripeSummaryResponseSchema,
    );
  },

  /** The platform's available, pending and in-transit money, read from Stripe by our server. */
  getBalance(): Promise<RevenueBalanceDto> {
    return apiRequest(
      { method: "GET", url: `${BASE_URL}/balance` },
      revenueBalanceResponseSchema,
    );
  },

  /**
   * One page of the payouts to the platform bank (read from Stripe by our server). Stripe pages by
   * cursor: `after` (older payouts) or `before` (newer payouts) is a payout id taken from the
   * previous answer's meta. Only what is set goes into the URL.
   */
  listPayouts(
    query: RevenuePayoutsQuery,
  ): Promise<{ items: PlatformPayoutDto[]; meta: RevenuePayoutsMeta }> {
    return apiRequestPage(
      {
        method: "GET",
        url: `${BASE_URL}/payouts`,
        params: {
          status: query.status,
          from: query.from,
          to: query.to,
          pageSize: query.pageSize,
          after: query.after || undefined,
          before: query.before || undefined,
        },
      },
      revenuePayoutsResponseSchema,
      revenuePayoutsMetaSchema,
    );
  },
};
