import type { ReactNode } from "react";
import { PageTabs, RefreshButton } from "@/src/core/ui";
import { REVENUE_ROUTES } from "../routes";
import type { DateRange } from "../utils/revenue-view";
import { DateRangeControl } from "./DateRangeControl";

type RevenueTabKey = "overview" | "transactions" | "payouts";

/**
 * The frame every Platform revenue page shares: the title, Refresh, the tabs (no counts: Stripe
 * cannot count its lists) and the date range. There is no CSV export (not a requirement) and no
 * "Open Stripe dashboard" button.
 */
export function RevenueShell({
  current,
  range,
  now,
  onRangeApply,
  onRefresh,
  refreshing = false,
  children,
}: {
  current: RevenueTabKey;
  range: DateRange;
  now: Date;
  onRangeApply: (range: DateRange) => void;
  /** Reads the page's figures again. Without it there is no Refresh button. */
  onRefresh?: () => void;
  /** True while that is going on: the button shows its spinner. */
  refreshing?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Platform revenue</h1>
          <p className="text-muted">
            Platform fee income, Stripe costs and payouts to the platform bank.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onRefresh && (
            <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
          )}
        </div>
      </div>

      <PageTabs
        label="Platform revenue sections"
        current={current}
        tabs={[
          { key: "overview", label: "Overview", href: REVENUE_ROUTES.overview },
          {
            key: "transactions",
            label: "Transactions",
            href: REVENUE_ROUTES.transactions,
          },
          {
            key: "payouts",
            label: "Payouts",
            href: REVENUE_ROUTES.payouts,
          },
        ]}
      />

      <DateRangeControl range={range} now={now} onApply={onRangeApply} />

      {children}
    </div>
  );
}
