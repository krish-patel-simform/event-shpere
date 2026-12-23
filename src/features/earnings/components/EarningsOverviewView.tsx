"use client";

import { Receipt } from "lucide-react";
import type { ReactNode } from "react";
import { DailyBarChartCard } from "@/src/core/charts/DailyBarChartCard";
import {
  Button,
  Kpi,
  SourceBadge,
  StateMessage,
  type DataSource,
} from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { isOverviewPeriod } from "../schemas/earnings-overview.schemas";
import type { EarningsOverview } from "../types/earnings";
import {
  formatCalendarDay,
  formatWeekdayDay,
  PERIOD_LABEL,
  periodPhrase,
  sumOfDays,
  toDailyBars,
  type Period,
} from "../utils/earnings-view";
import { BalanceLoading, BalanceUnavailable } from "./BalanceNotice";
import { BalanceSection } from "./BalanceSection";
import {
  RecentPayoutsLoading,
  RecentPayoutsUnavailable,
} from "./PayoutsNotice";
import { EarningsAlerts } from "./EarningsAlerts";
import { EarningsByEventTable } from "./EarningsByEventTable";
import { EarningsShell } from "./EarningsShell";
import { RecentPayouts } from "./RecentPayouts";

type Props = {
  state: "ready" | "loading" | "error";
  overview: EarningsOverview;
  period: Period;
  onPeriodChange: (period: Period) => void;
  /** The moment "numbers may be a few minutes old" is measured against; tests pass a fixed one. */
  now: Date;
  onRefresh: () => void;
  /** True while a Refresh is running: the Refresh button shows its spinner. */
  refreshing?: boolean;
  onRetry: () => void;
  /**
   * The balance area is read on its own, so it can be loading or unavailable while the sales are
   * ready. Default `ready` with `static` data (the sample), which is what the tests of this view use.
   */
  balanceState?: BalanceState;
  balanceSource?: DataSource;
  onRetryBalance?: () => void;
  /** The "Change interval" button under the Payout interval tile; the container decides if it shows. */
  scheduleAction?: ReactNode;
  /**
   * The payouts (recent payouts, "Paid to your bank", the failed-payout notice) are read on their
   * own too. Default `ready` with `static` data (the sample).
   */
  payoutsState?: "ready" | "loading" | "error";
  payoutsSource?: DataSource;
  onRetryPayouts?: () => void;
};

export type BalanceState = "ready" | "loading" | "stripe_unavailable" | "error";

function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading earnings"
      className="space-y-4 motion-reduce:animate-none"
    >
      <div className="h-32 animate-pulse rounded-lg bg-surface-subtle" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((tile) => (
          <div
            key={tile}
            className="h-24 animate-pulse rounded-lg bg-surface-subtle"
          />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-lg bg-surface-subtle" />
      <p className="sr-only">Loading earnings…</p>
    </div>
  );
}

/** The message stands alone on the page, not in a card, so it draws its own frame. */
const MESSAGE_FRAME = "rounded-lg border border-line bg-surface";

/**
 * The organizer's Earnings overview: where the money is (Stripe's balance), what was sold in the
 * chosen period, earnings per day and per event, and the latest payouts. The balance and the
 * payouts do not depend on the period; the sales figures, the chart and the event table do.
 */
export function EarningsOverviewView({
  state,
  overview,
  period,
  onPeriodChange,
  now,
  onRefresh,
  refreshing = false,
  onRetry,
  balanceState = "ready",
  balanceSource = "static",
  onRetryBalance = onRetry,
  scheduleAction,
  payoutsState = "ready",
  payoutsSource = "static",
  onRetryPayouts = onRetry,
}: Props) {
  const { summary, days, balance } = overview;
  const noSales = summary.paymentCount === 0;
  const first = days[0];
  const last = days[days.length - 1];
  const rangeLabel =
    first && last
      ? `${formatCalendarDay(first.date)} – ${formatCalendarDay(last.date)}`
      : PERIOD_LABEL[period];

  return (
    <EarningsShell
      current="overview"
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
        Period
        <select
          value={period}
          onChange={(event) => onPeriodChange(event.target.value as Period)}
          className="rounded-md border border-field bg-surface px-3 py-2.5 text-sm font-normal text-foreground"
        >
          {/* "Custom range" has no date inputs yet, so it is not offered. */}
          {(Object.keys(PERIOD_LABEL) as Period[])
            .filter((key) => key !== "custom")
            .map((key) => (
              <option key={key} value={key}>
                {PERIOD_LABEL[key]}
              </option>
            ))}
        </select>
      </label>

      {state === "loading" && <Loading />}

      {state === "error" && (
        <StateMessage
          icon={Receipt}
          className={MESSAGE_FRAME}
          title="We could not load your earnings"
          text="Your money is not affected. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      )}

      {state === "ready" && (
        <>
          {balanceState === "ready" && (
            <>
              <EarningsAlerts
                overview={overview}
                now={now}
                onRefresh={onRefresh}
              />
              <BalanceSection
                overview={overview}
                source={balanceSource}
                scheduleAction={scheduleAction}
              />
            </>
          )}
          {balanceState === "loading" && <BalanceLoading />}
          {(balanceState === "stripe_unavailable" ||
            balanceState === "error") && (
            <BalanceUnavailable
              reason={balanceState === "error" ? "server" : "stripe"}
              onRetry={onRetryBalance}
            />
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Kpi
              label={`Sales, ${periodPhrase(period)}`}
              badge={<SourceBadge source="live" />}
              value={formatMoney(summary.salesCents)}
              note={`${summary.paymentCount} payments for tickets and seats`}
            />
            <Kpi
              label="Refunded"
              badge={<SourceBadge source="live" />}
              value={formatMoney(summary.refundedCents)}
              note={`${summary.refundCount} refunds, in full or in part`}
            />
            <Kpi
              label="Paid to your bank"
              badge={<SourceBadge source={payoutsSource} />}
              value={
                payoutsState === "ready"
                  ? formatMoney(summary.paidToBankCents)
                  : "—"
              }
              note={
                payoutsState === "ready"
                  ? `${summary.payoutCount} payouts reached your bank`
                  : payoutsState === "loading"
                    ? "Reading your payouts…"
                    : "Not available right now"
              }
            />
          </div>

          {noSales ? (
            <StateMessage
              icon={Receipt}
              className={MESSAGE_FRAME}
              title={`No sales in ${periodPhrase(period)}`}
              text="Your balance and payouts do not depend on the period. Try a longer period to see earlier sales."
              action={
                <Button
                  variant="secondary"
                  onClick={() => onPeriodChange("30_days")}
                >
                  Show last 30 days
                </Button>
              }
            />
          ) : (
            <>
              <DailyBarChartCard
                title="Earnings per day"
                badge={<SourceBadge source="live" />}
                description={`After refunds · ${rangeLabel} · ${formatMoney(sumOfDays(days))} in total`}
                bars={toDailyBars(days)}
                amountHeading="Earned"
                formatAmount={formatMoney}
                ariaLabel={`Earnings per day, ${rangeLabel}`}
              />
              {/* A new period is a new card, so its page and search start over. */}
              {isOverviewPeriod(period) && (
                <EarningsByEventTable
                  key={period}
                  period={period}
                  rangeLabel={rangeLabel}
                />
              )}
            </>
          )}

          {payoutsState === "ready" && (
            <RecentPayouts
              payouts={overview.recentPayouts}
              source={payoutsSource}
              nextPayoutNote={
                balance.nextPayoutAt && balance.availableCents > 0
                  ? `Next payout: ${formatWeekdayDay(balance.nextPayoutAt)}, about ${formatMoney(balance.availableCents)}.`
                  : null
              }
            />
          )}
          {payoutsState === "loading" && <RecentPayoutsLoading />}
          {payoutsState === "error" && (
            <RecentPayoutsUnavailable onRetry={onRetryPayouts} />
          )}

          <p className="text-sm text-muted">
            You receive the price you set. The attendee also pays the platform
            fee on top, and EventSphere keeps it, so it never appears here.
            Pending money becomes available a few days after the payment, and
            payouts leave on the schedule Stripe sets. Stripe can change both.
          </p>
        </>
      )}
    </EarningsShell>
  );
}
