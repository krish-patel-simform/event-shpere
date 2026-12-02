"use client";

import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { useGetRevenueTransactions } from "../hooks/useGetRevenueTransactions";
import { presetRange, type DateRange } from "../utils/revenue-view";
import {
  RevenueTransactionsView,
  type LedgerTypeFilter,
} from "./RevenueTransactionsView";

/** Which page of Stripe's list is shown: the newest, or the lines older or newer than a line. */
type Cursor = { after?: string; before?: string };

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
  const [pageSize, setPageSize] = useState(10);
  const [cursor, setCursor] = useState<Cursor>({});

  const live = useGetRevenueTransactions({
    from: range.from,
    to: range.to,
    pageSize,
    type,
    after: cursor.after,
    before: cursor.before,
  });
  const meta = live.data?.meta;

  return (
    <RevenueTransactionsView
      state={live.isPending ? "loading" : live.isError ? "error" : "ready"}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      type={type}
      range={range}
      pageSize={pageSize}
      now={now}
      source="live"
      onTypeChange={(next) => {
        setType(next);
        setCursor({});
      }}
      onRangeApply={(next) => {
        setRange(next);
        setCursor({});
      }}
      onNext={() => {
        if (meta?.nextCursor) setCursor({ after: meta.nextCursor });
      }}
      onPrevious={() => {
        if (meta?.previousCursor) setCursor({ before: meta.previousCursor });
      }}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setCursor({});
      }}
      onRetry={() => void live.refetch()}
    />
  );
}
