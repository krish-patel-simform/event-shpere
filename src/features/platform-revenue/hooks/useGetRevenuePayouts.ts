"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { revenueApiService } from "../api/revenue-api.service";
import type {
  PlatformPayoutDto,
  RevenuePayoutsMeta,
  RevenuePayoutsQuery,
} from "../schemas/revenue-payouts.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Gets one page of the payouts to the platform bank from OUR server, which reads them from Stripe.
 * The cursor (`after` or `before`) is part of the query, so a new filter, range, page size or page
 * is a new query with its own skeleton, never the previous rows (no `placeholderData`). A Stripe
 * outage comes back as an error (the server answers 503 rather than a half list); the page says no
 * money is affected and offers Try again.
 */
export function useGetRevenuePayouts(query: RevenuePayoutsQuery) {
  return useQuery<
    { items: PlatformPayoutDto[]; meta: RevenuePayoutsMeta },
    ApiError
  >({
    queryKey: revenueQueryKeys.payouts(query),
    queryFn: () => revenueApiService.listPayouts(query),
    retry: false,
  });
}
