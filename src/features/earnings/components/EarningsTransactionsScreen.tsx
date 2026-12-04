"use client";

import { useState } from "react";
import { usePageByCursor } from "@/src/core/hooks/use-page-by-cursor";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useGetEarningsTransactions } from "../hooks/useGetEarningsTransactions";
import { isOverviewPeriod } from "../schemas/earnings-overview.schemas";
import type { Period } from "../utils/earnings-view";
import {
  EarningsTransactionsView,
  type LedgerTypeFilter,
} from "./EarningsTransactionsView";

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
  const paging = usePageByCursor();

  const live = useGetEarningsTransactions({
    // "Custom range" is not offered; the guard keeps the type honest.
    period: isOverviewPeriod(period) ? period : "all_time",
    type,
    pageSize: paging.pageSize,
    after: paging.after,
    before: paging.before,
  });
  const meta = live.data?.meta;
  const { refreshing, refresh } = useRefresh([() => live.refetch()]);

  return (
    <EarningsTransactionsView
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
      hasClosedAccounts={meta?.hasClosedAccounts ?? false}
      type={type}
      period={period}
      pageSize={paging.pageSize}
      source="live"
      onTypeChange={(next) => {
        setType(next);
        paging.backToNewest();
      }}
      onPeriodChange={(next) => {
        setPeriod(next);
        paging.backToNewest();
      }}
      onNext={() => paging.goNext(meta)}
      onPrevious={() => paging.goPrevious(meta)}
      onPageSizeChange={paging.changePageSize}
      onRetry={() => void live.refetch()}
    />
  );
}
