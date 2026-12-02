"use client";

import { useState } from "react";
import { useGetEarningsPayouts } from "../hooks/useGetEarningsPayouts";
import { isOverviewPeriod } from "../schemas/earnings-overview.schemas";
import {
  DEFAULT_PAYOUT_FILTERS,
  type PayoutFilters,
} from "../utils/earnings-view";
import { EarningsPayoutsView } from "./EarningsPayoutsView";

/** Which page of Stripe's list is shown: the newest, or the payouts older or newer than a payout. */
type Cursor = { after?: string; before?: string };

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
  const [pageSize, setPageSize] = useState(10);
  const [cursor, setCursor] = useState<Cursor>({});

  const live = useGetEarningsPayouts({
    status: filters.status,
    // "Custom range" is not offered; the guard keeps the type honest.
    period: isOverviewPeriod(filters.period) ? filters.period : "all_time",
    pageSize,
    after: cursor.after,
    before: cursor.before,
  });
  const meta = live.data?.meta;

  return (
    <EarningsPayoutsView
      state={live.isPending ? "loading" : live.isError ? "error" : "ready"}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      hasClosedAccounts={meta?.hasClosedAccounts ?? false}
      source="live"
      filters={filters}
      pageSize={pageSize}
      onFiltersChange={(change) => {
        setFilters((current) => ({ ...current, ...change }));
        setCursor({});
      }}
      onNext={() => {
        if (meta?.nextCursor) setCursor({ after: meta.nextCursor });
      }}
      onPrevious={() => {
        if (meta?.previousCursor) setCursor({ before: meta.previousCursor });
      }}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setCursor({});
      }}
      onRetry={() => void live.refetch()}
    />
  );
}
