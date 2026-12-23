"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { earningsQueryKeys } from "../hooks/earnings-cache";
import { useGetEarningsBalance } from "../hooks/useGetEarningsBalance";
import { useGetEarningsOverview } from "../hooks/useGetEarningsOverview";
import { useGetEarningsPayoutsSummary } from "../hooks/useGetEarningsPayoutsSummary";
import { ChangePayoutScheduleButton } from "./ChangePayoutScheduleButton";
import {
  isOverviewPeriod,
  type OverviewPeriod,
} from "../schemas/earnings-overview.schemas";
import type { EarningsOverview } from "../types/earnings";
import {
  EarningsOverviewView,
  type BalanceState,
} from "./EarningsOverviewView";

/**
 * What a part of the overview holds before its own read has answered. None of it is ever shown:
 * the view draws a part only when that part's state is `ready`, and otherwise draws a skeleton or
 * "could not load" in its place, so these zeros can never pass for real figures.
 */
const NOT_READ: EarningsOverview = {
  account: {
    state: "not_connected",
    scheduleLabel: null,
    bankLabel: null,
    disconnectedOn: null,
    firstPayoutFrom: null,
  },
  balance: {
    availableCents: 0,
    pendingCents: 0,
    inTransitCents: 0,
    nextPayoutAt: null,
    asOf: new Date(0).toISOString(),
    owedToPlatformCents: 0,
  },
  summary: {
    salesCents: 0,
    paymentCount: 0,
    refundedCents: 0,
    refundCount: 0,
    paidToBankCents: 0,
    payoutCount: 0,
  },
  days: [],
  recentPayouts: [],
  failedPayout: null,
};

/**
 * The routed Earnings overview. Three reads, each wired and shown on its own, so one slow source
 * never hides the others:
 * - LIVE from our database (`useGetEarningsOverview`): sales, refunded and earnings per day (the
 *   "Earnings by event" table reads its own pages, searched and paged by the server);
 * - LIVE from Stripe through our server (`useGetEarningsBalance`): available, pending, in transit,
 *   what is owed to the platform, the account's state, the payout schedule and the bank;
 * - LIVE from Stripe through our server (`useGetEarningsPayoutsSummary`): the recent payouts, the
 *   failed-payout notice and "Paid to your bank".
 * Nothing on this screen is sample data any more. (The next payout date and the first-payout hold
 * are left out because Stripe gives no date for them.)
 */
export function EarningsOverviewScreen() {
  const [period, setPeriod] = useState<OverviewPeriod>("30_days");
  const live = useGetEarningsOverview(period);
  const liveBalance = useGetEarningsBalance();
  const livePayouts = useGetEarningsPayoutsSummary({ period });
  const now = useNow(60_000);
  const queryClient = useQueryClient();
  // The Refresh button reads all of them again and shows the skeleton until they have answered.
  // The "Earnings by event" table is its own paged read: refetching its key reads the page on
  // screen again (the other pages are read when they are next opened).
  const { refreshing, refresh } = useRefresh([
    () => live.refetch(),
    () => liveBalance.refetch(),
    () => livePayouts.refetch(),
    () => queryClient.invalidateQueries({ queryKey: earningsQueryKeys.events }),
  ]);

  const sales = live.data;
  const money = liveBalance.data?.balance ?? null;
  const account = liveBalance.data?.account ?? null;
  const payouts = livePayouts.data;

  const overview: EarningsOverview = {
    account:
      money && account
        ? {
            state: account.state,
            disconnectedOn: account.disconnectedOn,
            scheduleLabel: account.scheduleLabel,
            bankLabel: account.bankLabel,
            // Stripe gives no date for the first held payout or the next one: not shown.
            firstPayoutFrom: null,
          }
        : NOT_READ.account,
    balance: money
      ? {
          availableCents: money.availableCents,
          pendingCents: money.pendingCents,
          inTransitCents: money.inTransitCents,
          owedToPlatformCents: money.owedToPlatformCents,
          asOf: money.asOf,
          nextPayoutAt: null,
        }
      : NOT_READ.balance,
    summary: {
      salesCents: sales?.summary.salesCents ?? 0,
      paymentCount: sales?.summary.paymentCount ?? 0,
      refundedCents: sales?.summary.refundedCents ?? 0,
      refundCount: sales?.summary.refundCount ?? 0,
      paidToBankCents: payouts?.paidToBankCents ?? 0,
      payoutCount: payouts?.paidCount ?? 0,
    },
    days: sales?.days ?? NOT_READ.days,
    recentPayouts: payouts?.recent ?? NOT_READ.recentPayouts,
    failedPayout: payouts?.failedPayout ?? null,
  };

  const balanceState: BalanceState = liveBalance.isPending
    ? "loading"
    : liveBalance.isError
      ? "error"
      : liveBalance.data?.stripe === "unavailable"
        ? "stripe_unavailable"
        : "ready";

  return (
    <EarningsOverviewView
      state={
        live.isPending || refreshing
          ? "loading"
          : live.isError
            ? "error"
            : "ready"
      }
      overview={overview}
      period={period}
      onPeriodChange={(next) => {
        if (isOverviewPeriod(next)) setPeriod(next);
      }}
      now={now}
      onRefresh={refresh}
      refreshing={refreshing}
      onRetry={() => void live.refetch()}
      balanceState={balanceState}
      balanceSource="live"
      onRetryBalance={() => void liveBalance.refetch()}
      scheduleAction={<ChangePayoutScheduleButton balance={liveBalance.data} />}
      payoutsState={
        livePayouts.isPending
          ? "loading"
          : livePayouts.isError
            ? "error"
            : "ready"
      }
      payoutsSource="live"
      onRetryPayouts={() => void livePayouts.refetch()}
    />
  );
}
