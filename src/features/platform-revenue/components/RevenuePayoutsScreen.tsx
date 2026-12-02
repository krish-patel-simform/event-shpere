"use client";

import { useMemo, useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  sampleBalances,
  sampleRevenueOverview,
  sampleRevenuePayouts,
  SAMPLE_NOW,
} from "../utils/revenue.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  filterPayouts,
  pageOf,
  type PayoutFilters,
} from "../utils/revenue-view";
import { RevenuePayoutsView } from "./RevenuePayoutsView";

type Preview = "normal" | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
};

/**
 * The routed Payouts tab, on sample data: the status filter, the date range and the paging work on
 * the sample in the browser. The "Preview" picker (marked Static) shows the loading and error
 * states; it goes away when the data is wired.
 */
export function RevenuePayoutsScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [filters, setFilters] = useState<PayoutFilters>(DEFAULT_PAYOUT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const matching = useMemo(
    () => filterPayouts(sampleRevenuePayouts, filters),
    [filters],
  );

  return (
    <div className="space-y-4">
      <StaticPreviewPicker
        className="mx-auto max-w-6xl"
        value={preview}
        options={PREVIEWS}
        onChange={setPreview}
      />
      <RevenuePayoutsView
        state={preview === "normal" ? "ready" : preview}
        rows={pageOf(matching, page, pageSize)}
        total={matching.length}
        balances={sampleBalances}
        transactionCount={sampleRevenueOverview.transactionCount}
        payoutCount={sampleRevenueOverview.payoutCount}
        filters={filters}
        page={page}
        pageSize={pageSize}
        now={SAMPLE_NOW}
        onFiltersChange={(change) => {
          setFilters((current) => ({ ...current, ...change }));
          setPage(1);
        }}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onRetry={() => setPreview("normal")}
      />
    </div>
  );
}
