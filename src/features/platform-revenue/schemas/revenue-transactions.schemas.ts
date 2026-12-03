import { z } from "zod";
import { revenueRangeQuerySchema } from "./revenue-overview.schemas";

// The admin's Transactions tab: GET /api/admin/revenue/transactions. One line of the PLATFORM's own
// Stripe ledger (its balance transactions), read LIVE from Stripe through our server: no database
// table is involved. Money is whole cents and signed (money out is negative).
//
// Paging is Stripe's own cursor paging: a page is asked for with `after` (the last line of the page
// before: older lines) or `before` (the first line of the page after: newer lines). Stripe keeps no
// "current page": the cursor is the whole memory. Stripe has no total and no page numbers, and a
// ledger line names no buyer or organizer, so there is no search and no organizer filter.

export const REVENUE_PAGE_SIZES = [10, 25, 50] as const;

/**
 * The ledger types the platform has and that the Type filter offers. Stripe filters by ONE type, so
 * each is its own choice. Any other type Stripe adds still shows under "All types".
 */
export const REVENUE_LEDGER_TYPES = [
  "charge",
  "refund",
  "application_fee",
  "application_fee_refund",
  "transfer",
  "transfer_refund",
  "payout",
] as const;

/** A Stripe balance transaction id (`txn_...`), used as the cursor. Admin-only, behind the permission. */
const cursor = z
  .string()
  .regex(/^txn_[A-Za-z0-9]{6,80}$/, "Not a valid cursor");

export const revenueTransactionsQuerySchema = z
  .object({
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
    type: z.enum(["all", ...REVENUE_LEDGER_TYPES]).default("all"),
    /** The last line of the page before this one: this page is the lines OLDER than it. */
    after: cursor.optional(),
    /** The first line of the page after this one: this page is the lines NEWER than it. */
    before: cursor.optional(),
  })
  .refine((query) => revenueRangeQuerySchema.safeParse(query).success, {
    message: "Pick a valid range of 12 months or less",
    path: ["to"],
  })
  .refine((query) => !(query.after && query.before), {
    message: "Use after or before, not both",
    path: ["before"],
  });
export type RevenueTransactionsQuery = z.infer<
  typeof revenueTransactionsQuerySchema
>;

const cents = z.number().int();

export const revenueLedgerLineSchema = z.object({
  /** Stripe's `txn_...`: the row key and the cursor. */
  id: z.string().regex(/^txn_[A-Za-z0-9]+$/),
  /** Stripe's type name, e.g. `charge`. The screen turns it into words (an unknown one stays readable). */
  type: z.string().min(1),
  /** Signed: money in is positive, money out (a refund, a transfer to an organizer) is negative. */
  amountCents: cents,
  /** What Stripe charged for this line (its processing cost). Never negative. */
  stripeCostCents: cents.nonnegative(),
  /** Amount minus Stripe's cost: what this line did to the platform balance. */
  netCents: cents,
  /** `pending` until `availableOn`, then `available`. */
  status: z.enum(["pending", "available"]),
  availableOn: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type RevenueLedgerLineDto = z.infer<typeof revenueLedgerLineSchema>;

export const revenueTransactionsResponseSchema = z.array(
  revenueLedgerLineSchema,
);

export const revenueTransactionsMetaSchema = z.object({
  pageSize: z.number().int().min(1),
  /** There are older lines: ask again with `after` = `nextCursor`. */
  hasNext: z.boolean(),
  /** There are newer lines: ask again with `before` = `previousCursor`. */
  hasPrevious: z.boolean(),
  /** The last line of this page; null on an empty page. */
  nextCursor: cursor.nullable(),
  /** The first line of this page; null on an empty page. */
  previousCursor: cursor.nullable(),
});
export type RevenueTransactionsMeta = z.infer<
  typeof revenueTransactionsMetaSchema
>;
