// Calls to the earnings API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. No request sends an organizer id: "mine" is always the login
// (httpOnly cookie).
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  updatePayoutScheduleResponseSchema,
  type UpdatePayoutScheduleBody,
  type UpdatePayoutScheduleResponse,
} from "../../../core/stripe/payout-schedule.schemas";
import {
  earningsBalanceResponseSchema,
  type EarningsBalanceDto,
} from "../schemas/earnings-balance.schemas";
import {
  earningsTransactionsMetaSchema,
  earningsTransactionsResponseSchema,
  type EarningsLedgerLineDto,
  type EarningsTransactionsMeta,
  type EarningsTransactionsQuery,
} from "../schemas/earnings-transactions.schemas";
import {
  earningsEventsMetaSchema,
  earningsEventsResponseSchema,
  type EarningsEventsMeta,
  type EarningsEventsQuery,
  type EventEarningsDto,
} from "../schemas/earnings-events.schemas";
import {
  earningsOverviewResponseSchema,
  type EarningsOverviewDto,
  type EarningsOverviewQuery,
} from "../schemas/earnings-overview.schemas";
import {
  earningsPayoutDetailResponseSchema,
  earningsPayoutsMetaSchema,
  earningsPayoutsResponseSchema,
  earningsPayoutsSummaryResponseSchema,
  type EarningsPayoutDetailDto,
  type EarningsPayoutsMeta,
  type EarningsPayoutsQuery,
  type EarningsPayoutsSummaryDto,
  type EarningsPayoutsSummaryQuery,
  type PayoutRowDto,
} from "../schemas/earnings-payouts.schemas";

const OVERVIEW_URL = "/organizer/earnings/overview";
const EVENTS_URL = "/organizer/earnings/events";
const BALANCE_URL = "/organizer/earnings/balance";
const PAYOUT_SCHEDULE_URL = "/organizer/earnings/payout-schedule";
const PAYOUTS_URL = "/organizer/earnings/payouts";
const TRANSACTIONS_URL = "/organizer/earnings/transactions";

export const earningsApiService = {
  /** Sales, refunds and earnings per day for a period, from our records. */
  getOverview(query: EarningsOverviewQuery): Promise<EarningsOverviewDto> {
    return apiRequest(
      { method: "GET", url: OVERVIEW_URL, params: { period: query.period } },
      earningsOverviewResponseSchema,
    );
  },

  /**
   * One page of "Earnings by event" for a period, searched by title, from our records. `meta.total`
   * counts every matching event and `meta.totals` is the Total row over all of them. Only what is
   * set goes into the URL (an empty search is left out).
   */
  listEventEarnings(
    query: EarningsEventsQuery,
  ): Promise<{ items: EventEarningsDto[]; meta: EarningsEventsMeta }> {
    return apiRequestPage(
      {
        method: "GET",
        url: EVENTS_URL,
        params: {
          period: query.period,
          search: query.search || undefined,
          page: query.page,
          pageSize: query.pageSize,
        },
      },
      earningsEventsResponseSchema,
      earningsEventsMetaSchema,
    );
  },

  /** Available, pending and in transit money, read from Stripe by our server. */
  getBalance(): Promise<EarningsBalanceDto> {
    return apiRequest(
      { method: "GET", url: BALANCE_URL },
      earningsBalanceResponseSchema,
    );
  },

  /**
   * Changes how often Stripe pays the organizer's money to their bank. The account is the
   * organizer's own, found by the server from the login. The answer is what Stripe says after the
   * change. 409 (no active payout account, or Stripe refused) and 503 (Stripe not answering) both
   * mean nothing changed.
   */
  updatePayoutSchedule(
    body: UpdatePayoutScheduleBody,
  ): Promise<UpdatePayoutScheduleResponse> {
    return apiRequest(
      { method: "PUT", url: PAYOUT_SCHEDULE_URL, data: body },
      updatePayoutScheduleResponseSchema,
    );
  },

  /**
   * One page of the organizer's payouts (read from Stripe by our server). Stripe pages by cursor:
   * `after` (older payouts) or `before` (newer payouts) is a payout id taken from the previous
   * answer's meta. Only what is set goes into the URL.
   */
  listPayouts(
    query: EarningsPayoutsQuery,
  ): Promise<{ items: PayoutRowDto[]; meta: EarningsPayoutsMeta }> {
    return apiRequestPage(
      {
        method: "GET",
        url: PAYOUTS_URL,
        params: {
          status: query.status,
          period: query.period,
          pageSize: query.pageSize,
          after: query.after || undefined,
          before: query.before || undefined,
        },
      },
      earningsPayoutsResponseSchema,
      earningsPayoutsMetaSchema,
    );
  },

  /** The overview's recent payouts, failed payout and "paid to your bank". */
  getPayoutsSummary(
    query: EarningsPayoutsSummaryQuery,
  ): Promise<EarningsPayoutsSummaryDto> {
    return apiRequest(
      {
        method: "GET",
        url: `${PAYOUTS_URL}/summary`,
        params: { period: query.period },
      },
      earningsPayoutsSummaryResponseSchema,
    );
  },

  /** One payout by its id. 404 for anything that is not this organizer's. */
  getPayout(payoutId: string): Promise<EarningsPayoutDetailDto> {
    return apiRequest(
      { method: "GET", url: `${PAYOUTS_URL}/${encodeURIComponent(payoutId)}` },
      earningsPayoutDetailResponseSchema,
    );
  },

  /**
   * One page of the organizer's own Stripe ledger. Stripe pages by cursor: `after` (older lines) or
   * `before` (newer lines) is a line id taken from the previous answer's meta. Only what is set
   * goes into the URL.
   */
  listTransactions(query: EarningsTransactionsQuery): Promise<{
    items: EarningsLedgerLineDto[];
    meta: EarningsTransactionsMeta;
  }> {
    return apiRequestPage(
      {
        method: "GET",
        url: TRANSACTIONS_URL,
        params: {
          period: query.period,
          type: query.type,
          pageSize: query.pageSize,
          after: query.after || undefined,
          before: query.before || undefined,
        },
      },
      earningsTransactionsResponseSchema,
      earningsTransactionsMetaSchema,
    );
  },
};
