"use client";

import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { usePageByCursor } from "@/src/core/hooks/use-page-by-cursor";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useGetRevenueBalance } from "../hooks/useGetRevenueBalance";
import { useGetRevenuePayouts } from "../hooks/useGetRevenuePayouts";
import type { PlatformBalances } from "../types/revenue";
import {
  DEFAULT_PAYOUT_FILTERS,
  presetRange,
  type PayoutFilters,
} from "../utils/revenue-view";
import { ChangeRevenuePayoutScheduleButton } from "./ChangeRevenuePayoutScheduleButton";
import { RevenuePayoutsView } from "./RevenuePayoutsView";

/**
 * The routed Payouts tab. LIVE from Stripe through our server, as two reads so each can fail alone:
 * - `useGetRevenuePayouts`: the payouts to the platform bank, with the status filter and the date
 *   range applied by Stripe, one page per Stripe call;
 * - `useGetRevenueBalance`: the three balances (available, pending, in transit).
 *
 * Stripe remembers nothing between calls, so THIS screen is the memory: it keeps the cursor of the
 * page being shown. Next asks for the payouts older than the last payout of this page (`after`),
 * Previous for the payouts newer than its first payout (`before`). Changing the status, the range
 * or the page size starts again from the newest page, because a cursor only makes sense for the
 * list it came from. Not real yet: the Lines column (it needs the lines inside each payout, a later
 * step), shown as a dash. Stripe cannot count, so there is no total and no tab count.
 */
export function RevenuePayoutsScreen() {
  const now = useNow(60_000);
  const [filters, setFilters] = useState<PayoutFilters>(() => ({
    ...DEFAULT_PAYOUT_FILTERS,
    range: presetRange("30_days", new Date()) ?? DEFAULT_PAYOUT_FILTERS.range,
  }));
  const paging = usePageByCursor();

  const live = useGetRevenuePayouts({
    status: filters.status,
    from: filters.range.from,
    to: filters.range.to,
    pageSize: paging.pageSize,
    after: paging.after,
    before: paging.before,
  });
  const liveBalance = useGetRevenueBalance();
  const meta = live.data?.meta;
  // The Refresh button reads both again; while it runs the old balances are not shown.
  const { refreshing, refresh } = useRefresh([
    () => live.refetch(),
    () => liveBalance.refetch(),
  ]);

  const stripeBalances = refreshing
    ? null
    : (liveBalance.data?.balances ?? null);
  const balances: PlatformBalances | null = stripeBalances
    ? {
        availableCents: stripeBalances.availableCents,
        // Stripe gives no date for the first payout of the available money.
        availableGoesOutAt: null,
        pendingCents: stripeBalances.pendingCents,
        inTransitCents: stripeBalances.inTransitCents,
        inTransitArrivesAt: stripeBalances.inTransitArrivesAt,
      }
    : null;

  return (
    <RevenuePayoutsView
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
      balances={balances}
      balancesNote={
        liveBalance.isPending || refreshing
          ? "Waiting for Stripe"
          : "Stripe is not answering"
      }
      balancesSource="live"
      scheduleLabel={liveBalance.data?.scheduleLabel ?? null}
      scheduleAction={
        <ChangeRevenuePayoutScheduleButton balance={liveBalance.data} />
      }
      source="live"
      filters={filters}
      pageSize={paging.pageSize}
      now={now}
      onFiltersChange={(change) => {
        setFilters((current) => ({ ...current, ...change }));
        paging.backToNewest();
      }}
      onNext={() => paging.goNext(meta)}
      onPrevious={() => paging.goPrevious(meta)}
      onPageSizeChange={paging.changePageSize}
      onRetry={() => {
        void live.refetch();
        void liveBalance.refetch();
      }}
    />
  );
}
