"use client";

import { useMemo, useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  sampleOverview,
  SAMPLE_NOW,
  sampleTransactions,
} from "../utils/earnings.sample";
import {
  DEFAULT_TRANSACTION_FILTERS,
  filterTransactions,
  pageOf,
  type TransactionFilters,
} from "../utils/earnings-view";
import { EarningsTransactionsView } from "./EarningsTransactionsView";

type Preview = "normal" | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
};

const EVENT_TITLES = [
  ...new Set(sampleTransactions.map((row) => row.eventTitle)),
];

/**
 * The routed Transactions tab, on sample data: the filters and the paging work on the sample in the
 * browser (the server will do that when the API exists). The "Preview" picker (marked Static)
 * shows the loading and error states; it goes away when the data is wired.
 */
export function EarningsTransactionsScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [filters, setFilters] = useState<TransactionFilters>(
    DEFAULT_TRANSACTION_FILTERS,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const matching = useMemo(
    () => filterTransactions(sampleTransactions, filters, SAMPLE_NOW),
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
      <EarningsTransactionsView
        state={preview === "normal" ? "ready" : preview}
        rows={pageOf(matching, page, pageSize)}
        total={matching.length}
        transactionCount={sampleOverview.transactionCount}
        payoutCount={sampleOverview.payoutCount}
        eventTitles={EVENT_TITLES}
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
