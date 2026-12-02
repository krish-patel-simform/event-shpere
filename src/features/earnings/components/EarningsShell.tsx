import { ExternalLink, FileDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button, PageTabs } from "@/src/core/ui";
import { EARNINGS_ROUTES } from "../routes";

type EarningsTabKey = "overview" | "transactions" | "payouts";

/**
 * The frame every Earnings page shares: the title, the two actions, and the tabs. The actions are
 * switched off because nothing backs them yet (the CSV export and the Stripe dashboard link need
 * the API); the Static badge on the page says so. The page tells which tab it is.
 */
export function EarningsShell({
  current,
  transactionCount,
  payoutCount,
  children,
}: {
  current: EarningsTabKey;
  transactionCount: number;
  payoutCount: number;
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
            count: transactionCount,
          },
          {
            key: "payouts",
            label: "Payouts",
            href: EARNINGS_ROUTES.payouts,
            count: payoutCount,
          },
        ]}
      />

      {children}
    </div>
  );
}
