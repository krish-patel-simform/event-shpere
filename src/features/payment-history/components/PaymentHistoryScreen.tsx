"use client";

import { useState } from "react";
import { useDebouncedValue } from "@/src/core/hooks/use-debounced-value";
import { useHasPermission } from "@/src/features/auth";
import { useGetMyPaymentHistory } from "../hooks/useGetMyPaymentHistory";
import {
  DEFAULT_FILTERS,
  toQuery,
  type HistoryFilters,
} from "../utils/payment-history-view";
import { PaymentHistory } from "./PaymentHistory";

/** How long the search box waits after the last key before the API is asked. */
const SEARCH_DELAY_MS = 300;
const DEFAULT_PAGE_SIZE = 10;

/**
 * The routed screen: it reads the buyer's history from our API and holds what the person chose
 * (filters, page, page size). A speaker is told apart by the speaker permission (one role per
 * user) and only differs in the empty-state wording: a speaker's own tickets are free, so they never
 * appear. The search is sent after a short pause; every other change is sent at once, and a change
 * of filter or page size starts again at page 1.
 */
export function PaymentHistoryScreen() {
  const isSpeaker = useHasPermission("SPEAKER_MANAGE_OWN");
  const [filters, setFilters] = useState<HistoryFilters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const search = useDebouncedValue(filters.search, SEARCH_DELAY_MS);
  const history = useGetMyPaymentHistory(
    toQuery({ ...filters, search }, page, pageSize),
  );

  function changeFilters(change: Partial<HistoryFilters>) {
    setFilters((current) => ({ ...current, ...change }));
    setPage(1);
  }
  function changePageSize(size: number) {
    setPageSize(size);
    setPage(1);
  }

  return (
    <PaymentHistory
      role={isSpeaker ? "speaker" : "attendee"}
      state={
        history.isPending ? "loading" : history.isError ? "error" : "ready"
      }
      rows={history.data?.items ?? []}
      total={history.data?.meta.total ?? 0}
      summary={history.data?.meta.summary}
      waiting={history.data?.meta.waiting ?? []}
      filters={filters}
      page={page}
      pageSize={pageSize}
      onFiltersChange={changeFilters}
      onPageChange={setPage}
      onPageSizeChange={changePageSize}
      onRetry={() => void history.refetch()}
      onRefresh={() => void history.refetch()}
      isRefreshing={history.isFetching}
    />
  );
}
