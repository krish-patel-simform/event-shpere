import { z } from "zod";
import { monthsBetween, MAX_RANGE_MONTHS } from "../utils/revenue-range";

// The admin's Platform revenue overview, the part that comes from OUR database (no Stripe):
// GET /api/admin/revenue/overview?from=2026-11-01&to=2026-11-30. Money is whole cents, USD only
// (older INR rows are left out of every total, not converted). The range is whole days in India
// time, both ends included, at most 12 months. Stripe's processing cost, the net revenue and the
// fees the screen shows are Stripe's to say: they are NOT in this response, the screen reads them
// from GET /api/admin/revenue/stripe-summary (revenue-stripe-summary.schemas.ts).

const day = z.iso.date("Use a date like 2026-11-10");

/** `from` and `to` of every revenue page: complete, in order, and no longer than 12 months. */
export const revenueRangeQuerySchema = z
  .object({ from: day, to: day })
  .refine((range) => range.from <= range.to, {
    message: "From must not be after To",
    path: ["to"],
  })
  .refine((range) => monthsBetween(range) <= MAX_RANGE_MONTHS, {
    message: `Pick a range of ${MAX_RANGE_MONTHS} months or less`,
    path: ["to"],
  });
export type RevenueRangeQuery = z.infer<typeof revenueRangeQuerySchema>;

const cents = z.number().int();
const count = z.number().int().nonnegative();

export const revenueOverviewResponseSchema = z.object({
  fee: z.object({
    /** The platform fee in force now, per payment. */
    currentCents: cents.nonnegative(),
    /** A change that has been set but has not started yet. */
    scheduled: z
      .object({ cents: cents.nonnegative(), from: z.iso.datetime() })
      .nullable(),
  }),
  /**
   * What OUR records count in the range: whether there were payments at all, and the Payments tile.
   * The fees collected and returned, Stripe's cost and the net are Stripe's to say and are not
   * here (see revenue-stripe-summary.schemas.ts).
   */
  breakdown: z.object({
    paymentCount: count,
    refundCount: count,
  }),
  /** Each fee's payments when the range spans a fee change, oldest fee first; else null. */
  feeChange: z
    .array(
      z.object({
        label: z.string(),
        count,
        feeCents: cents.nonnegative(),
      }),
    )
    .nullable(),
  /** What attendees were charged (price plus fee) for the payments in the range. */
  volumeCents: cents.nonnegative(),
  /** Oldest first; a day, a week's Monday or a month's first, by `groupBy`. */
  days: z.array(
    z.object({ date: z.iso.date(), count, feesCents: cents.nonnegative() }),
  ),
  groupBy: z.enum(["day", "week", "month"]),
  topOrganizers: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      owner: z.string(),
      payments: count,
      volumeCents: cents.nonnegative(),
      refunds: count,
      /** Fees collected minus fees returned. */
      feesCents: cents,
    }),
  ),
});
export type RevenueOverviewDto = z.infer<typeof revenueOverviewResponseSchema>;
