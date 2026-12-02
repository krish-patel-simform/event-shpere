"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type { EarningsBalanceDto } from "../schemas/earnings-balance.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets where the signed-in organizer's money is (available, pending, in transit) from OUR server,
 * which asks Stripe. `isPending` until it arrives, so the page shows a skeleton in its place.
 * Stripe not answering is NOT an error here: the server answers `stripe: "unavailable"` with no
 * figures, and the screen says so. `isError` means our own server failed.
 *
 * It is its own query (not part of the overview) so a Stripe slowdown never delays the sales
 * figures, and it does not re-ask when the period changes. Default freshness (60 s); the page has
 * a Refresh button (`refetch`). No `placeholderData`: old numbers are never shown as new ones.
 */
export function useGetEarningsBalance() {
  return useQuery<EarningsBalanceDto, ApiError>({
    queryKey: earningsQueryKeys.balance,
    queryFn: () => earningsApiService.getBalance(),
    retry: false,
  });
}
