"use client";

import { useMemo, useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  sampleOverview,
  SAMPLE_NOW,
  samplePayouts,
} from "../utils/earnings.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  filterPayouts,
  pageOf,
  type PayoutFilters,
} from "../utils/earnings-view";
import { EarningsPayoutsView } from "./EarningsPayoutsView";

type Preview = "normal" | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
};

/**
 * The routed Payouts tab, on sample data: the filters and the paging work on the sample in the
 * browser. The "Preview" picker (marked Static) shows the loading and error states; it goes away
 * when the data is wired.
 */
export function EarningsPayoutsScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [filters, setFilters] = useState<PayoutFilters>(DEFAULT_PAYOUT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const matching = useMemo(
    () => filterPayouts(samplePayouts, filters, SAMPLE_NOW),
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
      <EarningsPayoutsView
        state={preview === "normal" ? "ready" : preview}
        rows={pageOf(matching, page, pageSize)}
        total={matching.length}
        transactionCount={sampleOverview.transactionCount}
        payoutCount={sampleOverview.payoutCount}
        filters={filters}
        page={page}
        pageSize={pageSize}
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
