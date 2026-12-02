"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type {
  EarningsPayoutsSummaryDto,
  EarningsPayoutsSummaryQuery,
} from "../schemas/earnings-payouts.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets what the Earnings overview shows about payouts: the newest few, the failed one to warn
 * about, and "Paid to your bank" for the period. Its own query, so a Stripe slowdown never delays
 * the sales figures. Default freshness (60 s); the page's Refresh button reads it again. No
 * `placeholderData`.
 */
export function useGetEarningsPayoutsSummary(
  query: EarningsPayoutsSummaryQuery,
) {
  return useQuery<EarningsPayoutsSummaryDto, ApiError>({
    queryKey: earningsQueryKeys.payoutsSummary(query),
    queryFn: () => earningsApiService.getPayoutsSummary(query),
    retry: false,
  });
}
