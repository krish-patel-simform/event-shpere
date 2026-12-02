"use client";

import { useMemo, useState } from "react";
import { RevenuePayoutsView } from "../components/RevenuePayoutsView";
import {
  sampleBalances,
  sampleRevenuePayouts,
  SAMPLE_NOW,
} from "../utils/revenue.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  filterPayouts,
  pageOf,
  type PayoutFilters,
} from "../utils/revenue-view";

// The Payouts screen used to run on sample data, and its tests were written against that data
// (four payouts...). The screen is live now, so those assertions about the VIEW keep running here,
// through a tiny stand-in that does what Stripe and the live screen do together: filter the sample
// and hand the view one page, with `hasNext` / `hasPrevious` for Previous and Next. The live screen
// is tested with a mocked API in RevenuePayoutsScreen.test.tsx. The Transactions view has no
// stand-in: it shows one page of Stripe's cursor-paged ledger, and its tests build that page
// directly.

export function SampleRevenuePayoutsHarness() {
  const [filters, setFilters] = useState<PayoutFilters>(DEFAULT_PAYOUT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const matching = useMemo(
    () => filterPayouts(sampleRevenuePayouts, filters),
    [filters],
  );

  return (
    <RevenuePayoutsView
      state="ready"
      rows={pageOf(matching, page, pageSize)}
      hasNext={page * pageSize < matching.length}
      hasPrevious={page > 1}
      balances={sampleBalances}
      filters={filters}
      pageSize={pageSize}
      now={SAMPLE_NOW}
      onFiltersChange={(change) => {
        setFilters((current) => ({ ...current, ...change }));
        setPage(1);
      }}
      onNext={() => setPage((current) => current + 1)}
      onPrevious={() => setPage((current) => Math.max(1, current - 1))}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
      onRetry={() => undefined}
    />
  );
}
