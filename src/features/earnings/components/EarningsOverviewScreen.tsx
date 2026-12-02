"use client";

import { useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  overviewFor,
  SAMPLE_NOW,
  sampleOverview,
  STALE_NOW,
  type OverviewScenario,
} from "../utils/earnings.sample";
import type { Period } from "../utils/earnings-view";
import { EarningsOverviewView } from "./EarningsOverviewView";

type Preview = OverviewScenario | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
  not_connected: "No payout account yet",
  restricted: "Payouts paused by Stripe",
  disconnected: "Account disconnected",
  payout_failed: "A payout failed",
  negative_balance: "Balance below zero",
  first_payout_held: "New account: first payout held",
  no_sales: "No sales in the period",
  stale: "Numbers a few minutes old",
};

/**
 * The routed Earnings overview, on sample data. The "Preview" picker (marked Static) shows each
 * state of the page before the API exists; it goes away when the data is wired.
 */
export function EarningsOverviewScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [period, setPeriod] = useState<Period>("30_days");

  const scenario: OverviewScenario =
    preview === "loading" || preview === "error" ? "normal" : preview;
  const overview =
    preview === "loading" || preview === "error"
      ? sampleOverview
      : overviewFor(scenario);

  return (
    <div className="space-y-4">
      <StaticPreviewPicker
        className="mx-auto max-w-6xl"
        value={preview}
        options={PREVIEWS}
        onChange={setPreview}
      />
      <EarningsOverviewView
        state={
          preview === "loading"
            ? "loading"
            : preview === "error"
              ? "error"
              : "ready"
        }
        overview={overview}
        period={period}
        onPeriodChange={setPeriod}
        now={preview === "stale" ? STALE_NOW : SAMPLE_NOW}
        onRefresh={() => setPreview("normal")}
        onRetry={() => setPreview("normal")}
      />
    </div>
  );
}
