"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { revenueApiService } from "../api/revenue-api.service";
import type { RevenueBalanceDto } from "../schemas/revenue-payouts.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Gets where the PLATFORM's own money is (available, pending, on its way to the bank) from OUR
 * server, which asks Stripe. Stripe not answering is NOT an error here: the server answers
 * `stripe: "unavailable"` with no figures and the screen says so. `isError` means our own server
 * failed. Its own query, so a Stripe slowdown never delays the fees from our database, and it does
 * not re-ask when the date range changes. Default freshness (60 s); no `placeholderData`.
 */
export function useGetRevenueBalance() {
  return useQuery<RevenueBalanceDto, ApiError>({
    queryKey: revenueQueryKeys.balance,
    queryFn: () => revenueApiService.getBalance(),
    retry: false,
  });
}
