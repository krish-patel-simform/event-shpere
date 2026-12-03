"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { revenueApiService } from "../api/revenue-api.service";
import type { RevenueRangeQuery } from "../schemas/revenue-overview.schemas";
import type { RevenueStripeSummaryDto } from "../schemas/revenue-stripe-summary.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Gets what STRIPE says the platform earned in a range (fees collected and returned, Stripe's
 * cost, the net) from OUR server, which adds up the platform's Stripe ledger. Stripe not answering
 * is NOT an error here: the server answers `stripe: "unavailable"` (or `"too_large"`) with no
 * figures and the screen says so. `isError` means our own server failed. Its own query, so a Stripe
 * slowdown never delays the figures from our database. A new range is a new query (no
 * `placeholderData`); default freshness (60 s).
 */
export function useGetRevenueStripeSummary(range: RevenueRangeQuery) {
  return useQuery<RevenueStripeSummaryDto, ApiError>({
    queryKey: revenueQueryKeys.stripeSummary(range),
    queryFn: () => revenueApiService.getStripeSummary(range),
    retry: false,
  });
}
