"use client";

import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { usePageByCursor } from "@/src/core/hooks/use-page-by-cursor";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useGetRevenueTransactions } from "../hooks/useGetRevenueTransactions";
import { presetRange, type DateRange } from "../utils/revenue-view";
import {
  RevenueTransactionsView,
  type LedgerTypeFilter,
} from "./RevenueTransactionsView";

/** The range the page opens on: the last 30 days, counted from today in India time. */
function initialRange(): DateRange {
  return presetRange("30_days", new Date()) ?? { from: "", to: "" };
}

/**
 * The routed Transactions tab. LIVE from Stripe through our server (`useGetRevenueTransactions`):
 * the platform's own ledger in the date range, one page per Stripe call. Stripe remembers nothing
 * between calls, so THIS screen is the memory: it keeps the cursor of the page being shown. Next
 * asks for the lines older than the last line of this page (`after`), Previous for the lines newer
 * than its first line (`before`). Changing the type, the range or the page size starts again from
 * the newest page, because a cursor only makes sense for the list it came from.
 */
export function RevenueTransactionsScreen() {
  const now = useNow(60_000);
  const [range, setRange] = useState<DateRange>(initialRange);
  const [type, setType] = useState<LedgerTypeFilter>("all");
  const paging = usePageByCursor();

  const live = useGetRevenueTransactions({
    from: range.from,
    to: range.to,
    pageSize: paging.pageSize,
    type,
    after: paging.after,
    before: paging.before,
  });
  const meta = live.data?.meta;
  const { refreshing, refresh } = useRefresh([() => live.refetch()]);

  return (
    <RevenueTransactionsView
      state={
        live.isPending || refreshing
          ? "loading"
          : live.isError
            ? "error"
            : "ready"
      }
      onRefresh={refresh}
      refreshing={refreshing}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      type={type}
      range={range}
      pageSize={paging.pageSize}
      now={now}
      source="live"
      onTypeChange={(next) => {
        setType(next);
        paging.backToNewest();
      }}
      onRangeApply={(next) => {
        setRange(next);
        paging.backToNewest();
      }}
      onNext={() => paging.goNext(meta)}
      onPrevious={() => paging.goPrevious(meta)}
      onPageSizeChange={paging.changePageSize}
      onRetry={() => void live.refetch()}
    />
  );
}
