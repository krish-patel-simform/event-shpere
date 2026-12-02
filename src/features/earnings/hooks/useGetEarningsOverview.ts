"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type {
  EarningsOverviewDto,
  OverviewPeriod,
} from "../schemas/earnings-overview.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets the signed-in organizer's sales, refunds, earnings per day and per event for a period from
 * OUR server (their payments and refunds; no Stripe call). `isPending` until it arrives, so the
 * page shows its skeleton.
 *
 * A new period is a new query: it starts with `isPending` and the skeleton, never the previous
 * numbers (no `placeholderData`, on purpose). It uses the app's default freshness (60 s), so going
 * back to a period you saw a moment ago shows it at once; the page has a Refresh button
 * (`refetch`) to read it now.
 */
export function useGetEarningsOverview(period: OverviewPeriod) {
  return useQuery<EarningsOverviewDto, ApiError>({
    queryKey: earningsQueryKeys.overview(period),
    queryFn: () => earningsApiService.getOverview({ period }),
    retry: false,
  });
}
