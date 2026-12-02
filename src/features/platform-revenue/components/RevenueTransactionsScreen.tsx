"use client";

import { useMemo, useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  sampleRevenueOverview,
  sampleRevenueTransactions,
  SAMPLE_NOW,
} from "../utils/revenue.sample";
import {
  DEFAULT_TRANSACTION_FILTERS,
  filterTransactions,
  pageOf,
  type TransactionFilters,
} from "../utils/revenue-view";
import { RevenueTransactionsView } from "./RevenueTransactionsView";

type Preview = "normal" | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
};

/** The organizers that appear in the sample, for the Organizer filter. */
const ORGANIZERS = [
  ...new Map(
    sampleRevenueTransactions.map(
      (row) => [row.organizerId, row.organizerName] as const,
    ),
  ),
].map(([id, name]) => ({ id, name }));

/**
 * The routed Transactions tab, on sample data: the filters, the date range and the paging work on
 * the sample in the browser (the server will do that when the API exists). The "Preview" picker
 * (marked Static) shows the loading and error states; it goes away when the data is wired.
 */
export function RevenueTransactionsScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [filters, setFilters] = useState<TransactionFilters>(
    DEFAULT_TRANSACTION_FILTERS,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const matching = useMemo(
    () => filterTransactions(sampleRevenueTransactions, filters),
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
      <RevenueTransactionsView
        state={preview === "normal" ? "ready" : preview}
        rows={pageOf(matching, page, pageSize)}
        total={matching.length}
        transactionCount={sampleRevenueOverview.transactionCount}
        payoutCount={sampleRevenueOverview.payoutCount}
        organizers={ORGANIZERS}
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
