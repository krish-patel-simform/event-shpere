import { formatWeekdayDay } from "@/src/core/format/format-india";
import { Alert, Kpi, SourceBadge, type DataSource } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import type { RevenueOverview } from "../types/revenue";
import {
  formatExact as exact,
  formatSigned as signed,
} from "../utils/revenue-view";

/**
 * The four figures under the net revenue: payments and their volume (from our records) and the
 * platform balance and what is on its way to the bank (from Stripe, so they are a dash when Stripe
 * does not answer).
 */
export function RevenueTiles({
  overview,
  source = "static",
  stripeSource = "static",
}: {
  overview: RevenueOverview;
  /** Where the payments and the volume come from (our records). */
  source?: DataSource;
  /** Where the balance and the money in transit come from (Stripe). */
  stripeSource?: DataSource;
}) {
  const { breakdown, stripe } = overview;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi
        label="Payments"
        badge={<SourceBadge source={source} />}
        value={breakdown.paymentCount}
        note={`${breakdown.refundCount} refunds in the range`}
      />
      <Kpi
        label="Payment volume"
        badge={<SourceBadge source={source} />}
        value={formatMoney(overview.volumeCents)}
        note="Charged to attendees, fees included"
      />
      <Kpi
        label="Platform balance"
        badge={<SourceBadge source={stripeSource} />}
        value={stripe.balance ? signed(stripe.balance.availableCents) : "—"}
        note={
          stripe.balance
            ? `Available · ${signed(stripe.balance.pendingCents)} pending`
            : "Waiting for Stripe"
        }
        warn={(stripe.balance?.availableCents ?? 0) < 0}
      />
      <Kpi
        label="On its way to the bank"
        badge={<SourceBadge source={stripeSource} />}
        value={stripe.inTransit ? exact(stripe.inTransit.amountCents) : "—"}
        note={
          stripe.inTransit
            ? `Arrives ${formatWeekdayDay(stripe.inTransit.arrivesAt)}`
            : "Waiting for Stripe"
        }
      />
    </div>
  );
}

/** A range with a fee change: each fee's payments and the total, so the sum can be checked. */
export function FeeChangeCard({ overview }: { overview: RevenueOverview }) {
  if (!overview.feeChange) return null;
  const total = overview.feeChange.reduce(
    (sum, part) => sum + part.count * part.feeCents,
    0,
  );

  return (
    <Alert tone="info" title="The fee changed during this period">
      <p>
        {formatMoney(overview.feeChange[0].feeCents)} per payment until the
        change, then {formatMoney(overview.feeChange[1].feeCents)}. Fees
        collected add up both.
      </p>
      <ul className="mt-2 space-y-0.5 tabular-nums">
        {overview.feeChange.map((part) => (
          <li key={part.label} className="flex flex-wrap justify-between gap-3">
            <span>
              {part.label} · {part.count} payments ×{" "}
              {formatMoney(part.feeCents)}
            </span>
            <span>{exact(part.count * part.feeCents)}</span>
          </li>
        ))}
        <li className="flex flex-wrap justify-between gap-3 border-t border-line pt-1 font-semibold">
          <span>Fees collected</span>
          <span>{exact(total)}</span>
        </li>
      </ul>
    </Alert>
  );
}
