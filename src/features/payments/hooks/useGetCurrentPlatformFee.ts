"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { CurrentPlatformFeeDto } from "../schemas/platform-fee.schemas";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets the platform fee in force now (null before the first one is set). Public data, so any
 * page may use it. `staleTime: 0` and a refetch on every mount make a fee the admin just changed
 * show up the next time the page opens, and the page shows its skeleton first (no
 * `placeholderData`). This is only for showing the fee: what a payment really charges is decided
 * by the server when the attendee pays.
 */
export function useGetCurrentPlatformFee() {
  return useQuery<CurrentPlatformFeeDto | null, ApiError>({
    queryKey: paymentQueryKeys.currentPlatformFee,
    queryFn: () => paymentApiService.getCurrentPlatformFee(),
    staleTime: 0,
    refetchOnMount: "always",
  });
}
