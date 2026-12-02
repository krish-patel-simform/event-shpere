"use client";

import { useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import { useGetEarningsOverview } from "../hooks/useGetEarningsOverview";
import {
  OVERVIEW_PERIODS,
  type OverviewPeriod,
} from "../schemas/earnings-overview.schemas";
import type { EarningsOverview } from "../types/earnings";
import {
  overviewFor,
  SAMPLE_NOW,
  STALE_NOW,
  type OverviewScenario,
} from "../utils/earnings.sample";
import type { Period } from "../utils/earnings-view";
import { EarningsOverviewView } from "./EarningsOverviewView";

// The states that are still sample data. "Loading", "Could not load" and "No sales" are no longer
// here: they are real now (they come from the API call and from the organizer's own sales).
type Preview = Exclude<OverviewScenario, "no_sales">;

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  not_connected: "No payout account yet",
  restricted: "Payouts paused by Stripe",
  disconnected: "Account disconnected",
  payout_failed: "A payout failed",
  negative_balance: "Balance below zero",
  first_payout_held: "New account: first payout held",
  stale: "Numbers a few minutes old",
};

function isOverviewPeriod(period: Period): period is OverviewPeriod {
  return OVERVIEW_PERIODS.some((allowed) => allowed === period);
}

/**
 * The routed Earnings overview. LIVE (our database, no Stripe): sales, refunded, earnings per day,
 * earnings by event, and the Transactions tab count. STATIC (sample data, marked on screen): the
 * balance, the payout account, the recent payouts, "Paid to your bank" and the Payouts tab count,
 * which need Stripe and are wired in the next steps. The "Preview" picker (marked Static) only
 * switches those sample parts; it goes away when they are wired.
 */
export function EarningsOverviewScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [period, setPeriod] = useState<OverviewPeriod>("30_days");
  const live = useGetEarningsOverview(period);

  const sample = overviewFor(preview);
  const overview: EarningsOverview = live.data
    ? {
        ...sample,
        summary: { ...sample.summary, ...live.data.summary },
        days: live.data.days,
        events: live.data.events,
        transactionCount: live.data.transactionCount,
      }
    : sample;

  return (
    <div className="space-y-4">
      <StaticPreviewPicker
        className="mx-auto max-w-6xl"
        value={preview}
        options={PREVIEWS}
        onChange={setPreview}
      />
      <EarningsOverviewView
        state={live.isPending ? "loading" : live.isError ? "error" : "ready"}
        overview={overview}
        period={period}
        onPeriodChange={(next) => {
          if (isOverviewPeriod(next)) setPeriod(next);
        }}
        now={preview === "stale" ? STALE_NOW : SAMPLE_NOW}
        onRefresh={() => {
          setPreview("normal");
          void live.refetch();
        }}
        onRetry={() => void live.refetch()}
      />
    </div>
  );
}
