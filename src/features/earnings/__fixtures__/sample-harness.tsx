"use client";

import { useState } from "react";
import { SamplePagedHarness } from "../../../core/testing/sample-paged-harness";
import { EarningsPayoutsView } from "../components/EarningsPayoutsView";
import { PayoutDetailView } from "../components/PayoutDetailView";
import {
  SAMPLE_NOW,
  samplePayoutDetail,
  samplePayouts,
} from "../utils/earnings.sample";
import { DEFAULT_PAYOUT_FILTERS, filterPayouts } from "../utils/earnings-view";

// The payout screens used to run on sample data, and their tests were written against that data
// (13 payouts, a failed one, payouts with 15 lines...). The screens are live now, so those
// assertions about the VIEWS keep running here, through the shared stand-in in
// core/testing/sample-paged-harness. The live screens are tested with a mocked API in
// EarningsPayoutsScreen.test.tsx and PayoutDetailScreen.test.tsx.

export function SamplePayoutsHarness() {
  return (
    <SamplePagedHarness
      initialFilters={DEFAULT_PAYOUT_FILTERS}
      filter={(filters) => filterPayouts(samplePayouts, filters, SAMPLE_NOW)}
      renderView={(props) => <EarningsPayoutsView state="ready" {...props} />}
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
