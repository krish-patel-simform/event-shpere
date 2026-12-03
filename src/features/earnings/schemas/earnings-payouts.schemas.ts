import { z } from "zod";
import { OVERVIEW_PERIODS } from "./earnings-overview.schemas";

// The organizer's payouts, read LIVE from Stripe through our server:
//   GET /api/organizer/earnings/payouts            the list (filters, Stripe's after / before cursors)
//   GET /api/organizer/earnings/payouts/summary    the overview's recent payouts and totals
//   GET /api/organizer/earnings/payouts/[payoutId] one payout
// Money is whole cents. A payout's `id` is Stripe's `po_...` (decision D2 of the guide: it is safe
// to show because every read is checked against the signed-in organizer's own accounts, and
// another organizer's id is the same 404 as an unknown one). No account id (`acct_...`), bank
// account id, failure code or Stripe message travels out: `failureMessage` is OUR sentence.

export const PAYOUT_STATUSES = [
  "pending",
  "in_transit",
  "paid",
  "failed",
  "canceled",
] as const;
export type PayoutStatusValue = (typeof PAYOUT_STATUSES)[number];

export const PAYOUT_PAGE_SIZES = [10, 25, 50] as const;

/** `po_` and what Stripe puts after it, so a malformed id never reaches Stripe. */
export const payoutIdParam = z.object({
  payoutId: z
    .string()
    .regex(/^po_[A-Za-z0-9]{8,64}$/, "Payout id must be a valid payout id"),
});

/** A payout id used as a cursor: `po_` and what Stripe puts after it. */
const payoutCursor = z
  .string()
  .regex(/^po_[A-Za-z0-9]{8,64}$/, "Not a valid cursor");

// The list is paged with Stripe's own cursors: `after` (the last payout of the page before: this
// page is the OLDER payouts) or `before` (the first payout of the page after: this page is the
// NEWER payouts). Stripe keeps no "current page": the cursor is the whole memory. It has no total
// and no page numbers, so there are none here.
export const earningsPayoutsQuerySchema = z
  .object({
    status: z.enum(["all", ...PAYOUT_STATUSES]).default("all"),
    /** Filters on the day the payout was created (sent). */
    period: z.enum(OVERVIEW_PERIODS).default("all_time"),
    pageSize: z.coerce
      .number()
      .int()
      .refine((size) => PAYOUT_PAGE_SIZES.some((allowed) => allowed === size), {
        message: "Page size must be 10, 25 or 50",
      })
      .default(10),
    after: payoutCursor.optional(),
    before: payoutCursor.optional(),
  })
  .refine((query) => !(query.after && query.before), {
    message: "Use after or before, not both",
    path: ["before"],
  });
export type EarningsPayoutsQuery = z.infer<typeof earningsPayoutsQuerySchema>;

export const earningsPayoutsSummaryQuerySchema = z.object({
  /** The overview's period: only "Paid to your bank" depends on it. */
  period: z.enum(OVERVIEW_PERIODS).default("30_days"),
});
export type EarningsPayoutsSummaryQuery = z.infer<
  typeof earningsPayoutsSummaryQuerySchema
>;

export const payoutRowSchema = z.object({
  id: z.string().regex(/^po_[A-Za-z0-9]+$/),
  sentAt: z.iso.datetime(),
  /** Expected or actual arrival; null for a payout that never arrived (failed, canceled). */
  arrivesAt: z.iso.datetime().nullable(),
  amountCents: z.number().int().nonnegative(),
  /** "STRIPE TEST BANK ••0009", or "Bank account" when Stripe does not name it. */
  bankLabel: z.string(),
  status: z.enum(PAYOUT_STATUSES),
  /** OUR sentence for why a payout failed; null for every other status. */
  failureMessage: z.string().nullable(),
});
export type PayoutRowDto = z.infer<typeof payoutRowSchema>;

export const earningsPayoutsResponseSchema = z.array(payoutRowSchema);

export const earningsPayoutsMetaSchema = z.object({
  pageSize: z.number().int().min(1),
  /** There are older payouts: ask again with `after` = `nextCursor`. */
  hasNext: z.boolean(),
  /** There are newer payouts: ask again with `before` = `previousCursor`. */
  hasPrevious: z.boolean(),
  /** The last payout of this page; null on an empty page. */
  nextCursor: payoutCursor.nullable(),
  /** The first payout of this page; null on an empty page. */
  previousCursor: payoutCursor.nullable(),
  /**
   * The organizer has an earlier, closed payout account. Only the current account is listed (a
   * cursor belongs to one Stripe account), so the screen says the older ones are not shown.
   */
  hasClosedAccounts: z.boolean(),
});
export type EarningsPayoutsMeta = z.infer<typeof earningsPayoutsMetaSchema>;

export const earningsPayoutsSummaryResponseSchema = z.object({
  /** The newest payouts, whatever the period. */
  recent: z.array(payoutRowSchema),
  /** The latest payout that failed and has not been followed by a payout that went out. */
  failedPayout: payoutRowSchema.nullable(),
  /** Paid payouts that arrived in the period, and how many. */
  paidToBankCents: z.number().int().nonnegative(),
  paidCount: z.number().int().nonnegative(),
});
export type EarningsPayoutsSummaryDto = z.infer<
  typeof earningsPayoutsSummaryResponseSchema
>;

export const earningsPayoutDetailResponseSchema = z.object({
  payout: payoutRowSchema,
  /** When Stripe created the payout (the same moment as `sentAt`). */
  createdAt: z.iso.datetime(),
});
export type EarningsPayoutDetailDto = z.infer<
  typeof earningsPayoutDetailResponseSchema
>;
