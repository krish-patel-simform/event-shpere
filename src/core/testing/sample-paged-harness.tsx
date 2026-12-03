"use client";

import { useState, type ReactNode } from "react";

/** What a cursor-paged list view needs from its parent. Rows, the two page flags and the handlers. */
export type SamplePagedViewProps<Row, Filters> = {
  rows: Row[];
  hasNext: boolean;
  hasPrevious: boolean;
  filters: Filters;
  pageSize: number;
  onFiltersChange: (change: Partial<Filters>) => void;
  onNext: () => void;
  onPrevious: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

type SamplePagedHarnessProps<Row, Filters> = {
  initialFilters: Filters;
  /** The sample rows that match the filters. */
  filter: (filters: Filters) => readonly Row[];
  /** Draws the view under test with the props it is given. */
  renderView: (props: SamplePagedViewProps<Row, Filters>) => ReactNode;
};

/**
 * Test support. The list screens used to run on sample data, and their view tests were written
 * against that data. The screens are live now, so those assertions about the VIEWS keep running
 * through this small stand-in, which does what the old screens did: filter the sample in the browser
 * and walk it page by page, with Previous and Next like Stripe's cursor paging (`hasNext`,
 * `hasPrevious`, no total). The live screens are tested with a mocked API in their own test files.
 */
export function SamplePagedHarness<Row, Filters>({
  initialFilters,
  filter,
  renderView,
}: SamplePagedHarnessProps<Row, Filters>) {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const matching = filter(filters);

  return renderView({
    rows: matching.slice((page - 1) * pageSize, page * pageSize),
    hasNext: page * pageSize < matching.length,
    hasPrevious: page > 1,
    filters,
    pageSize,
    onFiltersChange: (change) => {
      setFilters((current) => ({ ...current, ...change }));
      setPage(1);
    },
    onNext: () => setPage((current) => current + 1),
    onPrevious: () => setPage((current) => Math.max(1, current - 1)),
    onPageSizeChange: (size) => {
      setPageSize(size);
      setPage(1);
    },
    onRetry: () => undefined,
  });
}
