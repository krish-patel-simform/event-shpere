"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { revenueApiService } from "../api/revenue-api.service";
import type {
  RevenueOverviewDto,
  RevenueRangeQuery,
} from "../schemas/revenue-overview.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Gets the platform's fees, volume, per-day chart, top organizers and fee change for a range from
 * OUR server (our payments, refunds and fee settings; no Stripe call). `isPending` until it
 * arrives, so the page shows its skeleton.
 *
 * A new range is a new query: it starts with `isPending` and the skeleton, never the previous
 * numbers (no `placeholderData`, on purpose). It uses the app's default freshness (60 s); the page
 * has a Refresh button (`refetch`) to read it now.
 */
export function useGetRevenueOverview(range: RevenueRangeQuery) {
  return useQuery<RevenueOverviewDto, ApiError>({
    queryKey: revenueQueryKeys.overview(range),
    queryFn: () => revenueApiService.getOverview(range),
    retry: false,
  });
}
