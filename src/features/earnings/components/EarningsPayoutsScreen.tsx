"use client";

import { useState } from "react";
import { usePageByCursor } from "@/src/core/hooks/use-page-by-cursor";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useGetEarningsPayouts } from "../hooks/useGetEarningsPayouts";
import { isOverviewPeriod } from "../schemas/earnings-overview.schemas";
import {
  DEFAULT_PAYOUT_FILTERS,
  type PayoutFilters,
} from "../utils/earnings-view";
import { EarningsPayoutsView } from "./EarningsPayoutsView";

/**
 * The routed Payouts tab. LIVE from Stripe through our server (`useGetEarningsPayouts`): the
 * organizer's payouts, one page per Stripe call. Stripe remembers nothing between calls, so THIS
 * screen is the memory: it keeps the cursor of the page being shown. Next asks for the payouts
 * older than the last payout of this page (`after`), Previous for the payouts newer than its first
 * payout (`before`). Changing the status, the period or the page size starts again from the newest
 * page, because a cursor only makes sense for the list it came from.
 */
export function EarningsPayoutsScreen() {
  const [filters, setFilters] = useState<PayoutFilters>(DEFAULT_PAYOUT_FILTERS);
  const paging = usePageByCursor();

  const live = useGetEarningsPayouts({
    status: filters.status,
    // "Custom range" is not offered; the guard keeps the type honest.
    period: isOverviewPeriod(filters.period) ? filters.period : "all_time",
    pageSize: paging.pageSize,
    after: paging.after,
    before: paging.before,
  });
  const meta = live.data?.meta;
  const { refreshing, refresh } = useRefresh([() => live.refetch()]);

  return (
    <EarningsPayoutsView
      state={
        live.isPending || refreshing
          ? "loading"
          : live.isError
            ? "error"
            : "ready"
      }
      onRefresh={refresh}
      refreshing={refreshing}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      hasClosedAccounts={meta?.hasClosedAccounts ?? false}
      source="live"
      filters={filters}
      pageSize={paging.pageSize}
      onFiltersChange={(change) => {
        setFilters((current) => ({ ...current, ...change }));
        paging.backToNewest();
      }}
      onNext={() => paging.goNext(meta)}
      onPrevious={() => paging.goPrevious(meta)}
      onPageSizeChange={paging.changePageSize}
      onRetry={() => void live.refetch()}
    />
  );
}
