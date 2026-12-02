"use client";

import { useState } from "react";
import { StaticPreviewPicker } from "@/src/core/ui";
import {
  revenueFor,
  SAMPLE_NOW,
  STALE_NOW,
  type RevenueScenario,
} from "../utils/revenue.sample";
import {
  DEFAULT_RANGE,
  formatRange,
  groupByOf,
  type DateRange,
} from "../utils/revenue-view";
import { RevenueOverviewView } from "./RevenueOverviewView";

type Preview = RevenueScenario | "loading" | "error";

const PREVIEWS: Record<Preview, string> = {
  normal: "Normal",
  loading: "Loading",
  error: "Could not load",
  no_payments: "No payments in the range",
  zero_fee: "Platform fee is $0",
  net_negative: "Net revenue below zero",
  stripe_unavailable: "Stripe not answering",
  mismatch: "Does not match Stripe",
  balance_negative: "Platform balance below zero",
  stale: "Numbers a few minutes old",
  fee_change: "Range spans a fee change",
  payout_failed: "A payout to the bank failed",
};

/**
 * The routed Platform revenue overview, on sample data. The "Preview" picker (marked Static) shows
 * each state of the page before the API exists, and the date range only changes the labels and the
 * grouping (the numbers are the sample's). It goes away when the data is wired.
 */
export function RevenueOverviewScreen() {
  const [preview, setPreview] = useState<Preview>("normal");
  const [range, setRange] = useState<DateRange>(DEFAULT_RANGE);

  const scenario: RevenueScenario =
    preview === "loading" || preview === "error" ? "normal" : preview;
  const base = revenueFor(scenario);
  // The normal overview follows the chosen range; the other states keep their own range and numbers.
  const overview =
    scenario === "normal"
      ? { ...base, rangeLabel: formatRange(range), groupBy: groupByOf(range) }
      : base;

  return (
    <div className="space-y-4">
      <StaticPreviewPicker
        className="mx-auto max-w-6xl"
        value={preview}
        options={PREVIEWS}
        onChange={setPreview}
      />
      <RevenueOverviewView
        state={
          preview === "loading"
            ? "loading"
            : preview === "error"
              ? "error"
              : "ready"
        }
        overview={overview}
        range={range}
        onRangeApply={setRange}
        now={preview === "stale" ? STALE_NOW : SAMPLE_NOW}
        onRefresh={() => setPreview("normal")}
        onRetry={() => setPreview("normal")}
      />
    </div>
  );
}
