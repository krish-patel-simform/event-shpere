import { z } from "zod";

// The organizer's Earnings overview, the part that comes from OUR database (no Stripe):
// GET /api/organizer/earnings/overview?period=30_days. Money is whole cents and is the price the
// organizer set (the platform fee is never part of it). Only the signed-in organizer's own
// payments and refunds are counted; no organizer id, user id or Stripe id travels in or out.

/** The periods the server can answer. (The screen's "Custom range" has no date inputs yet.) */
export const OVERVIEW_PERIODS = [
  "7_days",
  "30_days",
  "90_days",
  "this_year",
  "all_time",
] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

/** Narrows a period the screen holds (which also knows "custom") to one the server can answer. */
export function isOverviewPeriod(period: string): period is OverviewPeriod {
  return OVERVIEW_PERIODS.some((allowed) => allowed === period);
}

export const earningsOverviewQuerySchema = z.object({
  period: z.enum(OVERVIEW_PERIODS).default("30_days"),
});
export type EarningsOverviewQuery = z.infer<typeof earningsOverviewQuerySchema>;

const cents = z.number().int();
const count = z.number().int().nonnegative();

export const earningsOverviewResponseSchema = z.object({
  summary: z.object({
    /** Sum of the prices of the payments made in the period. */
    salesCents: cents,
    paymentCount: count,
    /** The price part of the refunds made in the period (never the platform fee). */
    refundedCents: cents,
    refundCount: count,
  }),
  /** Oldest first. `amountCents` is sales minus refunds of that day (below zero when refunds win). */
  days: z.array(
    z.object({
      date: z.iso.date(),
      count,
      amountCents: cents,
    }),
  ),
  events: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      tickets: count,
      seats: count,
      salesCents: cents,
      refundedCents: cents,
      netCents: cents,
    }),
  ),
});
export type EarningsOverviewDto = z.infer<
  typeof earningsOverviewResponseSchema
>;
