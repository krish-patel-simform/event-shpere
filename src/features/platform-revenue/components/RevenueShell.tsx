import { ExternalLink, FileDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button, PageTabs, RefreshButton } from "@/src/core/ui";
import { REVENUE_ROUTES } from "../routes";
import type { DateRange } from "../utils/revenue-view";
import { DateRangeControl } from "./DateRangeControl";

type RevenueTabKey = "overview" | "transactions" | "payouts";

/**
 * The frame every Platform revenue page shares: the title, Refresh, the two actions, the tabs (no
 * counts: Stripe cannot count its lists) and the date range. The two actions are switched off
 * because nothing backs them yet (the CSV export and the Stripe dashboard link need the API); the
 * Static badge on the page says so.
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
          <Button
            variant="secondary"
            disabled
            title="Needs the export API (not built yet)"
          >
            <FileDown aria-hidden="true" className="size-4" />
            Export CSV
          </Button>
          <Button
            variant="secondary"
            disabled
            title="Needs the Stripe dashboard link (not built yet)"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            Open Stripe dashboard
          </Button>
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
