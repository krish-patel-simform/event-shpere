"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type {
  EarningsPayoutsMeta,
  EarningsPayoutsQuery,
  PayoutRowDto,
} from "../schemas/earnings-payouts.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets one page of the signed-in organizer's payouts from OUR server, which reads them from
 * Stripe. `isPending` until it arrives, so the page shows its skeleton.
 *
 * A new filter or page is a new query: it starts with `isPending` and the skeleton, never the
 * previous rows (no `placeholderData`, on purpose). Default freshness (60 s), so coming back to a
 * list you saw a moment ago shows it at once. `isError` is also what a Stripe outage looks like
 * (the server answers 503 rather than a half list); the page says money is not affected and offers
 * Try again.
 */
export function useGetEarningsPayouts(query: EarningsPayoutsQuery) {
  return useQuery<
    { items: PayoutRowDto[]; meta: EarningsPayoutsMeta },
    ApiError
  >({
    queryKey: earningsQueryKeys.payouts(query),
    queryFn: () => earningsApiService.listPayouts(query),
    retry: false,
  });
}
