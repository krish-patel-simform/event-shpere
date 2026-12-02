"use client";

import { useState } from "react";
import { useGetEarningsTransactions } from "../hooks/useGetEarningsTransactions";
import { isOverviewPeriod } from "../schemas/earnings-overview.schemas";
import type { Period } from "../utils/earnings-view";
import {
  EarningsTransactionsView,
  type LedgerTypeFilter,
} from "./EarningsTransactionsView";

/** Which page of Stripe's list is shown: the newest, or the lines older or newer than a line. */
type Cursor = { after?: string; before?: string };

/**
 * The routed Transactions tab. LIVE from Stripe through our server (`useGetEarningsTransactions`):
 * the organizer's own ledger, one page per Stripe call. Stripe remembers nothing between calls, so
 * THIS screen is the memory: it keeps the cursor of the page being shown. Next asks for the lines
 * older than the last line of this page (`after`), Previous for the lines newer than its first line
 * (`before`). Changing the type, the period or the page size starts again from the newest page,
 * because a cursor only makes sense for the list it came from.
 */
export function EarningsTransactionsScreen() {
  const [type, setType] = useState<LedgerTypeFilter>("all");
  const [period, setPeriod] = useState<Period>("all_time");
  const [pageSize, setPageSize] = useState(10);
  const [cursor, setCursor] = useState<Cursor>({});

  const live = useGetEarningsTransactions({
    // "Custom range" is not offered; the guard keeps the type honest.
    period: isOverviewPeriod(period) ? period : "all_time",
    type,
    pageSize,
    after: cursor.after,
    before: cursor.before,
  });
  const meta = live.data?.meta;

  return (
    <EarningsTransactionsView
      state={live.isPending ? "loading" : live.isError ? "error" : "ready"}
      rows={live.data?.items ?? []}
      hasNext={meta?.hasNext ?? false}
      hasPrevious={meta?.hasPrevious ?? false}
      hasClosedAccounts={meta?.hasClosedAccounts ?? false}
      type={type}
      period={period}
      pageSize={pageSize}
      source="live"
      onTypeChange={(next) => {
        setType(next);
        setCursor({});
      }}
      onPeriodChange={(next) => {
        setPeriod(next);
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
