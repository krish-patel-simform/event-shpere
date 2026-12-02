import { CircleAlert, CircleCheck } from "lucide-react";
import { formatDayTime } from "@/src/core/format/format-india";
import { Card } from "@/src/core/ui";
import type { RevenueOverview } from "../types/revenue";
import {
  formatExact as exact,
  formatSigned as signed,
} from "../utils/revenue-view";

/**
 * "Matches Stripe": our totals against Stripe's for the same range, checked every night. Each row
 * shows both numbers and an equals sign or a not-equals sign, so a gap is never missed.
 */
export function ReconciliationCard({
  overview,
}: {
  overview: RevenueOverview;
}) {
  const r = overview.reconciliation;
  const matches = r.status === "match";
  const rows: { label: string; ours: string; theirs: string; same: boolean }[] =
    [
      {
        label: "Payments",
        ours: String(r.paymentsOurs),
        theirs: String(r.paymentsStripe),
        same: r.paymentsOurs === r.paymentsStripe,
      },
      {
        label: "Fees collected",
        ours: exact(r.feesOursCents),
        theirs: exact(r.feesStripeCents),
        same: r.feesOursCents === r.feesStripeCents,
      },
      {
        label: "Fees returned",
        ours: signed(-r.feesReturnedOursCents),
        theirs: signed(-r.feesReturnedStripeCents),
        same: r.feesReturnedOursCents === r.feesReturnedStripeCents,
      },
    ];

  return (
    <Card title="Matches Stripe">
      <p className="mb-3 flex items-center gap-2 font-semibold">
        {matches ? (
          <CircleCheck aria-hidden="true" className="size-5 text-success" />
        ) : (
          <CircleAlert aria-hidden="true" className="size-5 text-danger" />
        )}
        {matches ? "All match" : "Some numbers differ"}
      </p>
      <ul className="space-y-1.5 text-sm">
        {rows.map((row) => (
          <li
            key={row.label}
            className="flex flex-wrap items-baseline justify-between gap-3"
          >
            <span>{row.label}</span>
            <span className="tabular-nums">
              {row.ours} {row.same ? "=" : "≠"} {row.theirs}
              <span className="sr-only">
                {row.same ? " (match)" : " (they differ)"}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">
        Our records against Stripe&apos;s, checked every night. Last check{" "}
        {formatDayTime(r.checkedAt)}.
      </p>
    </Card>
  );
}
