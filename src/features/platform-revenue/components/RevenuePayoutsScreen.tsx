"use client";

import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { useGetRevenueBalance } from "../hooks/useGetRevenueBalance";
import { useGetRevenuePayouts } from "../hooks/useGetRevenuePayouts";
import type { PlatformBalances } from "../types/revenue";
import {
  DEFAULT_PAYOUT_FILTERS,
  presetRange,
  type PayoutFilters,
} from "../utils/revenue-view";
import { RevenuePayoutsView } from "./RevenuePayoutsView";

/** Which page of Stripe's list is shown: the newest, or the payouts older or newer than a payout. */
type Cursor = { after?: string; before?: string };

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
  const [pageSize, setPageSize] = useState(10);
  const [cursor, setCursor] = useState<Cursor>({});

  const live = useGetRevenuePayouts({
    status: filters.status,
    from: filters.range.from,
    to: filters.range.to,
    pageSize,
    after: cursor.after,
    before: cursor.before,
  });
  const liveBalance = useGetRevenueBalance();
  const meta = live.data?.meta;

  const stripeBalances = liveBalance.data?.balances ?? null;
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
      state={live.isPending ? "loading" : live.isError ? "error" : "ready"}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      balances={balances}
      balancesNote={
        liveBalance.isPending ? "Waiting for Stripe" : "Stripe is not answering"
      }
      balancesSource="live"
      source="live"
      filters={filters}
      pageSize={pageSize}
      now={now}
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
      onRetry={() => {
        void live.refetch();
        void liveBalance.refetch();
      }}
    />
  );
}
