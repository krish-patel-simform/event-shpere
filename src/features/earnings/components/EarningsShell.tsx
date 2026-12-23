import type { ReactNode } from "react";
import { PageTabs, RefreshButton } from "@/src/core/ui";
import { OpenStripeDashboardButton } from "@/src/features/payments";
import { EARNINGS_ROUTES } from "../routes";

type EarningsTabKey = "overview" | "transactions" | "payouts";

/**
 * The frame every Earnings page shares: the title, Refresh, "Open Stripe dashboard", and the tabs.
 * The dashboard button calls the same API as the Payout account page (the payments feature owns
 * it). There is no CSV export (not a requirement). The page tells which tab it is and, when it
 * reads live figures, hands over `onRefresh` to show the Refresh button.
 */
export function EarningsShell({
  current,
  onRefresh,
  refreshing = false,
  children,
}: {
  current: EarningsTabKey;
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
          <h1 className="text-2xl font-semibold">Earnings</h1>
          <p className="text-muted">
            Money from your tickets and session seats, and when it reaches your
            bank.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onRefresh && (
            <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
          )}
          <OpenStripeDashboardButton />
        </div>
      </div>

      <PageTabs
        label="Earnings sections"
        current={current}
        tabs={[
          {
            key: "overview",
            label: "Overview",
            href: EARNINGS_ROUTES.overview,
          },
          {
            key: "transactions",
            label: "Transactions",
            href: EARNINGS_ROUTES.transactions,
          },
          {
            key: "payouts",
            label: "Payouts",
            href: EARNINGS_ROUTES.payouts,
          },
        ]}
      />

      {children}
    </div>
  );
}
