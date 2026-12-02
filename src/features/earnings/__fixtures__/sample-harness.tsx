"use client";

import { useMemo, useState } from "react";
import { EarningsPayoutsView } from "../components/EarningsPayoutsView";
import { PayoutDetailView } from "../components/PayoutDetailView";
import {
  SAMPLE_NOW,
  samplePayoutDetail,
  samplePayouts,
} from "../utils/earnings.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  filterPayouts,
  pageOf,
  type PayoutFilters,
} from "../utils/earnings-view";

// The payout screens used to run on sample data, and their tests were written against that data
// (13 payouts, a failed one, payouts with 15 lines...). The screens are live now, so those
// assertions about the VIEWS keep running here, through a tiny stand-in that does what the old
// screens did: filter the sample in the browser and walk it page by page (Previous / Next, like
// Stripe's cursor paging: hasNext / hasPrevious, no total). The live screens are tested with a
// mocked API in EarningsPayoutsScreen.test.tsx and PayoutDetailScreen.test.tsx.

export function SamplePayoutsHarness() {
  const [filters, setFilters] = useState<PayoutFilters>(DEFAULT_PAYOUT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const matching = useMemo(
    () => filterPayouts(samplePayouts, filters, SAMPLE_NOW),
    [filters],
  );

  return (
    <EarningsPayoutsView
      state="ready"
      rows={pageOf(matching, page, pageSize)}
      hasNext={page * pageSize < matching.length}
      hasPrevious={page > 1}
      filters={filters}
      pageSize={pageSize}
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

export function SamplePayoutDetailHarness({ payoutId }: { payoutId: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const detail = samplePayoutDetail(payoutId);

  return (
    <PayoutDetailView
      state={detail ? "ready" : "not_found"}
      detail={detail}
      page={page}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
      onRetry={() => undefined}
    />
  );
}
