import { addDays, dayKey } from "@/src/core/format/india-day";
import {
  analyticsRangeQuerySchema,
  ANALYTICS_DEFAULT_RANGE_DAYS,
  type AnalyticsRangeRequest,
} from "../schemas/organizer-analytics.schemas";

/** What the organizer picks above the widgets: a ready-made range, or two days of their own. */
export type AnalyticsRangePreset = "7" | "30" | "90" | "custom";

export const ANALYTICS_RANGE_PRESETS: readonly {
  key: AnalyticsRangePreset;
  label: string;
}[] = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
  { key: "custom", label: "Custom" },
];

export type AnalyticsRangeChoice = {
  /** What the widgets ask the server for ({} = the server's default). */
  range: AnalyticsRangeRequest;
  /** Why a custom range cannot be used yet (null when it can, or when it is not custom). */
  problem: string | null;
};

/**
 * The request for a choice. The default (30 days) sends nothing, so the server's own default
 * applies. A custom range that is incomplete or wrong falls back to the default and says why:
 * the widgets never ask the server for something it would refuse.
 */
export function chooseAnalyticsRange(
  preset: AnalyticsRangePreset,
  custom: { from: string; to: string },
  now: Date,
): AnalyticsRangeChoice {
  if (preset === "custom") {
    if (!custom.from || !custom.to) {
      return { range: {}, problem: "Choose both a first and a last day." };
    }
    const parsed = analyticsRangeQuerySchema.safeParse(custom);
    return parsed.success
      ? { range: { from: custom.from, to: custom.to }, problem: null }
      : {
          range: {},
          problem: parsed.error.issues[0]?.message ?? "Choose a valid range.",
        };
  }
  if (Number(preset) === ANALYTICS_DEFAULT_RANGE_DAYS) {
    return { range: {}, problem: null };
  }
  const to = dayKey(now.toISOString());
  return {
    range: { from: addDays(to, -(Number(preset) - 1)), to },
    problem: null,
  };
}
