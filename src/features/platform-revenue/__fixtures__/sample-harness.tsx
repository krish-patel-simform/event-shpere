"use client";

import { SamplePagedHarness } from "../../../core/testing/sample-paged-harness";
import { RevenuePayoutsView } from "../components/RevenuePayoutsView";
import {
  sampleBalances,
  sampleRevenuePayouts,
  SAMPLE_NOW,
} from "../utils/revenue.sample";
import { DEFAULT_PAYOUT_FILTERS, filterPayouts } from "../utils/revenue-view";

// The Payouts screen used to run on sample data, and its tests were written against that data
// (four payouts...). The screen is live now, so those assertions about the VIEW keep running here,
// through the shared stand-in in core/testing/sample-paged-harness, which does what Stripe and the
// live screen do together: filter the sample and hand the view one page, with `hasNext` /
// `hasPrevious` for Previous and Next. The live screen is tested with a mocked API in
// RevenuePayoutsScreen.test.tsx. The Transactions view has no stand-in: it shows one page of
// Stripe's cursor-paged ledger, and its tests build that page directly.

export function SampleRevenuePayoutsHarness() {
  return (
    <SamplePagedHarness
      initialFilters={DEFAULT_PAYOUT_FILTERS}
      filter={(filters) => filterPayouts(sampleRevenuePayouts, filters)}
      renderView={(props) => (
        <RevenuePayoutsView
          state="ready"
          balances={sampleBalances}
          now={SAMPLE_NOW}
          {...props}
        />
      )}
    />
  );
}
