"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type { EarningsPayoutDetailDto } from "../schemas/earnings-payouts.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets one payout of the signed-in organizer by the id in the address. A 404 (not this
 * organizer's, or no such payout: the same answer) comes back as an `ApiError` with status 404, so
 * the page says "We can't find this payout". A 404 is not retried, and neither is anything else.
 */
export function useGetEarningsPayout(payoutId: string) {
  return useQuery<EarningsPayoutDetailDto, ApiError>({
    queryKey: earningsQueryKeys.payout(payoutId),
    queryFn: () => earningsApiService.getPayout(payoutId),
    retry: false,
  });
}
