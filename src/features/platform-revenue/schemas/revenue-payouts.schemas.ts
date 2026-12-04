import { z } from "zod";
import { payoutScheduleDtoSchema } from "../../../core/stripe/payout-schedule.schemas";
import { REVENUE_PAGE_SIZES } from "./revenue-transactions.schemas";

// The PLATFORM's own Stripe money, read LIVE from Stripe through our server (no `Stripe-Account`
// header: this is EventSphere's account, not an organizer's):
//   GET /api/admin/revenue/balance   available, pending, in transit, and a failed payout to warn about
//   GET /api/admin/revenue/payouts   the payouts to the platform bank, with filters and Stripe's
//                                    cursor paging (`after` older, `before` newer)
// Money is whole cents. The payout `id` is Stripe's `po_...`; no account or bank id travels out.

export const PLATFORM_PAYOUT_STATUSES = [
  "pending",
  "in_transit",
  "paid",
  "failed",
  "canceled",
] as const;

export const platformPayoutRowSchema = z.object({
  id: z.string().regex(/^po_[A-Za-z0-9]+$/),
  sentAt: z.iso.datetime(),
  /** Expected or actual arrival; null for a payout that never arrived (failed, canceled). */
  arrivesAt: z.iso.datetime().nullable(),
  amountCents: z.number().int().nonnegative(),
  /** "STRIPE TEST BANK ••0009", or "Bank account" when Stripe does not name it. */
  bankLabel: z.string(),
  status: z.enum(PLATFORM_PAYOUT_STATUSES),
});
export type PlatformPayoutDto = z.infer<typeof platformPayoutRowSchema>;

/** A Stripe payout id (`po_...`), used as the cursor. Admin-only, behind the permission. */
const cursor = z.string().regex(/^po_[A-Za-z0-9]{6,80}$/, "Not a valid cursor");

export const revenuePayoutsQuerySchema = z
  .object({
    status: z.enum(["all", ...PLATFORM_PAYOUT_STATUSES]).default("all"),
    from: z.iso.date("Use a date like 2026-11-10"),
    to: z.iso.date("Use a date like 2026-11-10"),
    pageSize: z.coerce
      .number()
      .int()
      .refine(
        (size) => REVENUE_PAGE_SIZES.some((allowed) => allowed === size),
        { message: "Page size must be 10, 25 or 50" },
      )
      .default(10),
    /** The last payout of the page before this one: this page is the payouts OLDER than it. */
    after: cursor.optional(),
    /** The first payout of the page after this one: this page is the payouts NEWER than it. */
    before: cursor.optional(),
  })
  .refine((query) => query.from <= query.to, {
    message: "From must not be after To",
    path: ["to"],
  })
  .refine((query) => !(query.after && query.before), {
    message: "Use after or before, not both",
    path: ["before"],
  });
export type RevenuePayoutsQuery = z.infer<typeof revenuePayoutsQuerySchema>;

export const revenuePayoutsResponseSchema = z.array(platformPayoutRowSchema);

// Stripe's own cursor paging: no page number, no total, no count (Stripe cannot give them).
export const revenuePayoutsMetaSchema = z.object({
  pageSize: z.number().int().min(1),
  /** There are older payouts: ask again with `after` = `nextCursor`. */
  hasNext: z.boolean(),
  /** There are newer payouts: ask again with `before` = `previousCursor`. */
  hasPrevious: z.boolean(),
  /** The last payout of this page; null on an empty page. */
  nextCursor: cursor.nullable(),
  /** The first payout of this page; null on an empty page. */
  previousCursor: cursor.nullable(),
});
export type RevenuePayoutsMeta = z.infer<typeof revenuePayoutsMetaSchema>;

export const revenueBalanceResponseSchema = z.object({
  /**
   * - `ok`: Stripe answered, `balances` is its figures.
   * - `unavailable`: Stripe did not answer. `balances` is null: never a made-up zero.
   */
  stripe: z.enum(["ok", "unavailable"]),
  balances: z
    .object({
      /** Can be below zero (refunds and costs higher than the fees available). */
      availableCents: z.number().int(),
      /** Can be below zero too (refunds that went out against payments still pending). */
      pendingCents: z.number().int(),
      /** Payouts sent that have not reached the bank yet (status pending or in transit). */
      inTransitCents: z.number().int().nonnegative(),
      /** When the in-transit money arrives; null when nothing is in transit. */
      inTransitArrivesAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  /** The latest payout that failed and has not been followed by one that went out. */
  failedPayout: platformPayoutRowSchema.nullable(),
  /**
   * How often Stripe pays the platform bank, in words ("Daily", "Weekly on Fridays"), from the
   * platform's Balance Settings. Null when Stripe did not say (or does not answer): the screen then
   * shows a dash, never a guess.
   */
  scheduleLabel: z.string().nullable(),
  /** The same schedule as data, for the "Change interval" form to start from; null when unknown. */
  schedule: payoutScheduleDtoSchema.nullable(),
  /** When Stripe was asked. */
  asOf: z.iso.datetime(),
});
export type RevenueBalanceDto = z.infer<typeof revenueBalanceResponseSchema>;
