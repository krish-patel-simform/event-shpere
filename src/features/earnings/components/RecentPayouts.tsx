import Link from "next/link";
import { Card, SourceBadge, type DataSource } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { EARNINGS_ROUTES, payoutPath } from "../routes";
import type { PayoutRow } from "../types/earnings";
import { payoutTiming } from "../utils/earnings-view";
import { PayoutStatusBadge } from "./StatusBadges";

/** The latest payouts at a glance, each linking to the payments inside it. */
export function RecentPayouts({
  payouts,
  nextPayoutNote,
  source = "static",
}: {
  payouts: readonly PayoutRow[];
  /** `live` once the payouts come from Stripe, `static` while they are sample data. */
  source?: DataSource;
  /** "Next payout: Fri 4 Dec, about $8,395." or empty. */
  nextPayoutNote: string | null;
}) {
  return (
    <Card
      title="Recent payouts"
      action={
        <div className="flex items-center gap-3">
          <SourceBadge source={source} />
          <Link
            href={EARNINGS_ROUTES.payouts}
            className="text-sm font-semibold text-link hover:underline"
          >
            All payouts
          </Link>
        </div>
      }
    >
      {payouts.length === 0 ? (
        <p className="py-6 text-center text-muted">
          No payouts yet. The first one appears here once it is sent.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {payouts.map((payout) => (
            <li key={payout.id}>
              <Link
                href={payoutPath(payout.id)}
                className="block space-y-1 rounded-md border border-line p-3 hover:bg-surface-subtle"
              >
                <p className="text-lg font-semibold tabular-nums">
                  {formatMoney(payout.amountCents)}
                </p>
                <p className="text-sm text-muted">{payoutTiming(payout)}</p>
                <PayoutStatusBadge status={payout.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextPayoutNote && (
        <p className="mt-3 text-sm text-muted">{nextPayoutNote}</p>
      )}
    </Card>
  );
}
