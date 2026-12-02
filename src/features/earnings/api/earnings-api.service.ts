// Calls to the earnings API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. No request sends an organizer id: "mine" is always the login
// (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  earningsOverviewResponseSchema,
  type EarningsOverviewDto,
  type EarningsOverviewQuery,
} from "../schemas/earnings-overview.schemas";

const OVERVIEW_URL = "/organizer/earnings/overview";

export const earningsApiService = {
  /** Sales, refunds, earnings per day and per event for a period, from our records. */
  getOverview(query: EarningsOverviewQuery): Promise<EarningsOverviewDto> {
    return apiRequest(
      { method: "GET", url: OVERVIEW_URL, params: { period: query.period } },
      earningsOverviewResponseSchema,
    );
  },
};
