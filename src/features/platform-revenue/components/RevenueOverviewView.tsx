"use client";

import { Receipt } from "lucide-react";
import { DailyBarChartCard } from "@/src/core/charts/DailyBarChartCard";
import {
  Button,
  SourceBadge,
  StateMessage,
  type DataSource,
} from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import type { RevenueOverview } from "../types/revenue";
import {
  presetRange,
  sumOfFees,
  toFeeBars,
  type DateRange,
} from "../utils/revenue-view";
import { FeeChangeCard, RevenueTiles } from "./RevenueTiles";
import { NetRevenueCard } from "./NetRevenueCard";
import { RevenueAlerts } from "./RevenueAlerts";
import { RevenueShell } from "./RevenueShell";
import { TopOrganizersTable } from "./TopOrganizersTable";

type Props = {
  state: "ready" | "loading" | "error";
  overview: RevenueOverview;
  range: DateRange;
  onRangeApply: (range: DateRange) => void;
  now: Date;
  onRefresh: () => void;
  /** True while a Refresh is running: the Refresh button shows its spinner. */
  refreshing?: boolean;
  onRetry: () => void;
  /** Where the fees, volume, chart and organizers come from: `live` (our records) or `static` (sample). */
  source?: DataSource;
  /** Where the balance tiles come from: `live` (Stripe) or `static` (sample). */
  stripeSource?: DataSource;
};

const GROUP_WORD = { day: "day", week: "week", month: "month" } as const;
const GROUP_HEADING = { day: "Date", week: "Week", month: "Month" } as const;

/** The message stands alone on the page, not in a card, so it draws its own frame. */
const MESSAGE_FRAME = "rounded-lg border border-line bg-surface";

/**
 * The admin's Platform revenue overview: net revenue and how it adds up, the platform balance and
 * what is on its way to the bank, fees per day and the top organizers.
 * Fees and the chart come from our records; the balance comes from Stripe, so a Stripe outage
 * hides only the balance figures, never the fees.
 */
export function RevenueOverviewView({
  state,
  overview,
  range,
  onRangeApply,
  now,
  onRefresh,
  refreshing = false,
  onRetry,
  source = "static",
  stripeSource = "static",
}: Props) {
  const noPayments = overview.breakdown.paymentCount === 0;
  const bars = toFeeBars(overview.days);
  const word = GROUP_WORD[overview.groupBy];

  return (
    <RevenueShell
      current="overview"
      range={range}
      now={now}
      onRangeApply={onRangeApply}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      {state === "loading" && (
        <div role="status" aria-label="Loading revenue" className="space-y-4">
          <div className="h-40 animate-pulse rounded-lg bg-surface-subtle" />
          <div className="grid gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((tile) => (
              <div
                key={tile}
                className="h-24 animate-pulse rounded-lg bg-surface-subtle"
              />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-lg bg-surface-subtle" />
          <p className="sr-only">Loading revenue…</p>
        </div>
      )}

      {state === "error" && (
        <StateMessage
          icon={Receipt}
          className={MESSAGE_FRAME}
          title="We could not load platform revenue"
          text="No money is affected. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      )}

      {state === "ready" && (
        <>
          <RevenueAlerts overview={overview} now={now} onRefresh={onRefresh} />

          {noPayments ? (
            <StateMessage
              icon={Receipt}
              className={MESSAGE_FRAME}
              title="No payments in this date range"
              text="Fees show up here once attendees pay for tickets or session seats. Try a wider range."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    const last30 = presetRange("30_days", now);
                    if (last30) onRangeApply(last30);
                  }}
                >
                  Show last 30 days
                </Button>
              }
            />
          ) : (
            <>
              <NetRevenueCard
                overview={overview}
                source={source}
                stripeSource={stripeSource}
              />
              <FeeChangeCard overview={overview} />
              <RevenueTiles
                overview={overview}
                source={source}
                stripeSource={stripeSource}
              />
              <DailyBarChartCard
                title={`Fees collected per ${word}`}
                badge={<SourceBadge source={source} />}
                description={`${overview.rangeLabel} · ${formatMoney(sumOfFees(overview.days))} in total, before refunds and Stripe's cost`}
                bars={bars}
                amountHeading="Fees"
                groupHeading={GROUP_HEADING[overview.groupBy]}
                formatAmount={formatMoney}
                ariaLabel={`Fees collected per ${word}, ${overview.rangeLabel}`}
              />
              <TopOrganizersTable
                organizers={overview.topOrganizers}
                rangeLabel={overview.rangeLabel}
                source={source}
              />
            </>
          )}

          <p className="text-sm text-muted">
            Net revenue is the platform fee minus what Stripe charges
            EventSphere to process each payment. Organizers always receive the
            full price they set, so none of this is theirs. Stripe keeps its
            processing cost when a payment is refunded, so a refund costs the
            platform that amount.
          </p>
        </>
      )}
    </RevenueShell>
  );
}
