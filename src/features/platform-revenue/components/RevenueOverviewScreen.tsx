"use client";

import { useState } from "react";
import { useNow } from "@/src/core/hooks/use-now";
import { useRefresh } from "@/src/core/hooks/use-refresh";
import { useGetRevenueBalance } from "../hooks/useGetRevenueBalance";
import { useGetRevenueOverview } from "../hooks/useGetRevenueOverview";
import { useGetRevenueStripeSummary } from "../hooks/useGetRevenueStripeSummary";
import type { RevenueOverview } from "../types/revenue";
import {
  formatRange,
  presetRange,
  type DateRange,
} from "../utils/revenue-view";
import { RevenueOverviewView } from "./RevenueOverviewView";

/** The range the page opens on: the last 30 days, counted from today in India time. */
function initialRange(): DateRange {
  return presetRange("30_days", new Date()) ?? { from: "", to: "" };
}

/**
 * What the overview holds before its own read has answered. None of it is ever shown: the view
 * draws the figures only when the sales read is `ready`, so these zeros can never pass for real
 * numbers.
 */
const NOT_READ = {
  fee: { currentCents: 0, scheduled: null },
  breakdown: { paymentCount: 0, refundCount: 0 },
  feeChange: null,
  volumeCents: 0,
  days: [],
  groupBy: "day",
  topOrganizers: [],
} as const;

/**
 * The routed Platform revenue overview, built like the organizer's Earnings: what OUR records say
 * and what STRIPE says are separate reads, each wired and shown on its own, so a Stripe slowdown
 * never hides the fees:
 * - LIVE from our database (`useGetRevenueOverview`): volume, fees per day, the top 3 organizers,
 *   the fee change, and the payment and refund counts (the Payments tile, "were there payments?");
 * - LIVE from Stripe through our server (`useGetRevenueBalance`): the platform balance, the money
 *   on its way to the bank, and a failed payout to warn about;
 * - LIVE from Stripe's ledger (`useGetRevenueStripeSummary`): the fees collected and returned,
 *   the payment and refund counts of the net revenue card, Stripe's processing cost and the net
 *   revenue. Our records are not compared with them on screen.
 */
export function RevenueOverviewScreen() {
  const [range, setRange] = useState<DateRange>(initialRange);
  const live = useGetRevenueOverview(range);
  const liveBalance = useGetRevenueBalance();
  const liveSummary = useGetRevenueStripeSummary(range);
  const now = useNow(60_000);
  // The Refresh button reads all three again and shows the skeleton until they have answered.
  const { refreshing, refresh } = useRefresh([
    () => live.refetch(),
    () => liveBalance.refetch(),
    () => liveSummary.refetch(),
  ]);

  const sales = live.data;
  const stripe = liveBalance.data;
  const balances = stripe?.balances ?? null;
  const summary = liveSummary.data;
  const figures = summary?.figures ?? null;

  // Where Stripe's own figures stand: our own server failing is the same as Stripe not answering.
  const stripeFigures: RevenueOverview["stripeFigures"] = liveSummary.isPending
    ? "loading"
    : liveSummary.isError || !summary
      ? "unavailable"
      : summary.stripe === "ok"
        ? "ok"
        : summary.stripe;

  const read = sales ?? NOT_READ;

  const overview: RevenueOverview = {
    rangeLabel: formatRange(range),
    fee: read.fee,
    feeChange: read.feeChange,
    volumeCents: read.volumeCents,
    days: read.days,
    groupBy: read.groupBy,
    // The organizer's net is Stripe's to say and a ledger line names no organizer: a dash.
    topOrganizers: read.topOrganizers.map((org) => ({
      ...org,
      netCents: null,
    })),
    breakdown: {
      // Ours: whether there were payments at all, and the Payments tile.
      paymentCount: read.breakdown.paymentCount,
      refundCount: read.breakdown.refundCount,
      feePerPaymentCents: read.fee.currentCents,
      // Stripe's to say, from its ledger. The net revenue card shows them from `stripeLedger`
      // (a dash while Stripe has not answered), never from these.
      feesCollectedCents: figures?.feesCollectedCents ?? 0,
      feesReturnedCents: figures?.feesReturnedCents ?? 0,
      stripeCostCents: figures?.stripeCostCents ?? null,
      netCents: figures?.netCents ?? null,
    },
    stripeFigures,
    stripeLedger: figures
      ? {
          paymentCount: figures.paymentCount,
          refundCount: figures.refundCount,
          feesCollectedCents: figures.feesCollectedCents,
          feesReturnedCents: figures.feesReturnedCents,
        }
      : null,
    failedPayout: stripe?.failedPayout ?? null,
    stripe: {
      // While Stripe is still being asked it is not "not answering": only an answer that says so, or
      // a failure of our own server, turns the "Stripe is not answering" notice on.
      available: liveBalance.isPending
        ? true
        : !liveBalance.isError && stripe?.stripe === "ok",
      balance: balances
        ? {
            availableCents: balances.availableCents,
            pendingCents: balances.pendingCents,
          }
        : null,
      inTransit:
        balances && balances.inTransitCents > 0 && balances.inTransitArrivesAt
          ? {
              amountCents: balances.inTransitCents,
              arrivesAt: balances.inTransitArrivesAt,
            }
          : null,
      // Until Stripe has answered there is no "as of": use now, so no "numbers are old" notice.
      asOf: stripe?.asOf ?? now.toISOString(),
    },
  };

  return (
    <RevenueOverviewView
      state={
        live.isPending || refreshing
          ? "loading"
          : live.isError
            ? "error"
            : "ready"
      }
      overview={overview}
      range={range}
      onRangeApply={setRange}
      now={now}
      onRefresh={refresh}
      refreshing={refreshing}
      onRetry={refresh}
      source="live"
      stripeSource="live"
    />
  );
}
