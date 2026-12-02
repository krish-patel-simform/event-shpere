import { z } from "zod";

// What STRIPE says about the platform's revenue for a range of days:
//   GET /api/admin/revenue/stripe-summary?from=2026-11-01&to=2026-11-30
// Read live from the platform's own Stripe ledger (no `Stripe-Account` header). It is its own
// endpoint, like the balance, so a Stripe outage never hides the figures from our own database.
// Money is whole cents. When Stripe does not answer, or the range holds more ledger lines than we
// read, `figures` is null: never a made-up zero, never a partial total.

const cents = z.number().int();
const count = z.number().int().nonnegative();

export const revenueStripeSummaryResponseSchema = z.object({
  /**
   * - `ok`: `figures` holds Stripe's numbers.
   * - `unavailable`: Stripe did not answer.
   * - `too_large`: the range has more ledger lines than we read, so a total would be wrong.
   */
  stripe: z.enum(["ok", "unavailable", "too_large"]),
  figures: z
    .object({
      /** Payments Stripe confirmed (`charge` lines). */
      paymentCount: count,
      /** Refunds Stripe made (`refund` lines). */
      refundCount: count,
      /** The platform fee kept on them (`application_fee` lines). */
      feesCollectedCents: cents.nonnegative(),
      /** The fee given back on organizer cancels (`application_fee_refund` lines). */
      feesReturnedCents: cents.nonnegative(),
      /** What Stripe charged to process the payments (the `fee` of the `charge` lines). */
      stripeCostCents: cents.nonnegative(),
      /** Fees collected minus fees returned minus Stripe's cost. Can be negative. */
      netCents: cents,
    })
    .nullable(),
  /** When Stripe was asked. */
  asOf: z.iso.datetime(),
});
export type RevenueStripeSummaryDto = z.infer<
  typeof revenueStripeSummaryResponseSchema
>;
