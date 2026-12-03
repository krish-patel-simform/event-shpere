import { z } from "zod";
import { OVERVIEW_PERIODS } from "./earnings-overview.schemas";

// The organizer's Transactions tab: GET /api/organizer/earnings/transactions. One line of the
// organizer's OWN Stripe ledger (the balance transactions of their connected account), read LIVE
// from Stripe through our server: no table of ours is involved. Money is whole cents and signed
// (money out is negative). No account id (`acct_...`) travels out.
//
// Paging is Stripe's own cursor paging: a page is asked for with `after` (the last line of the page
// before: older lines) or `before` (the first line of the page after: newer lines). Stripe keeps no
// "current page": the cursor is the whole memory. Stripe has no total and no page numbers, and a
// ledger line names no buyer or event, so there is no search, no event filter and no count.
//
// Only the organizer's CURRENT payout account is read (the open one, or the newest closed one when
// none is open); lines of an earlier, closed account are not listed here.

export const TRANSACTION_PAGE_SIZES = [10, 25, 50] as const;

/**
 * The ledger types a connected account has that the Type filter offers (measured in test mode):
 * `payment` (a ticket paid), `payment_refund` (a refund) and `payout` (money sent to the bank).
 * Stripe filters by ONE type, so each is its own choice. Any other type Stripe adds still shows
 * under "All types".
 */
export const TRANSACTION_LEDGER_TYPES = [
  "payment",
  "payment_refund",
  "payout",
] as const;

/** A Stripe balance transaction id (`txn_...`), used as the cursor. */
const cursor = z
  .string()
  .regex(/^txn_[A-Za-z0-9]{6,80}$/, "Not a valid cursor");

export const earningsTransactionsQuerySchema = z
  .object({
    /** Filters on the moment the line was created. */
    period: z.enum(OVERVIEW_PERIODS).default("all_time"),
    type: z.enum(["all", ...TRANSACTION_LEDGER_TYPES]).default("all"),
    pageSize: z.coerce
      .number()
      .int()
      .refine(
        (size) => TRANSACTION_PAGE_SIZES.some((allowed) => allowed === size),
        { message: "Page size must be 10, 25 or 50" },
      )
      .default(10),
    /** The last line of the page before this one: this page is the lines OLDER than it. */
    after: cursor.optional(),
    /** The first line of the page after this one: this page is the lines NEWER than it. */
    before: cursor.optional(),
  })
  .refine((query) => !(query.after && query.before), {
    message: "Use after or before, not both",
    path: ["before"],
  });
export type EarningsTransactionsQuery = z.infer<
  typeof earningsTransactionsQuerySchema
>;

const cents = z.number().int();

export const earningsLedgerLineSchema = z.object({
  /** Stripe's `txn_...`: the row key and the cursor. */
  id: z.string().regex(/^txn_[A-Za-z0-9]+$/),
  /** Stripe's type name, e.g. `payment`. The screen turns it into words (an unknown one stays readable). */
  type: z.string().min(1),
  /** Signed: what the line moved on the organizer's account (a payment's full charge, a payout is negative). */
  amountCents: cents,
  /** What the platform kept on this line (EventSphere's fee). Never negative. */
  platformFeeCents: cents.nonnegative(),
  /** Amount minus the platform fee: what this line did to the organizer's balance. */
  netCents: cents,
  /** `pending` until `availableOn`, then `available`. */
  status: z.enum(["pending", "available"]),
  availableOn: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type EarningsLedgerLineDto = z.infer<typeof earningsLedgerLineSchema>;

export const earningsTransactionsResponseSchema = z.array(
  earningsLedgerLineSchema,
);

export const earningsTransactionsMetaSchema = z.object({
  pageSize: z.number().int().min(1),
  /** There are older lines: ask again with `after` = `nextCursor`. */
  hasNext: z.boolean(),
  /** There are newer lines: ask again with `before` = `previousCursor`. */
  hasPrevious: z.boolean(),
  /** The last line of this page; null on an empty page. */
  nextCursor: cursor.nullable(),
  /** The first line of this page; null on an empty page. */
  previousCursor: cursor.nullable(),
  /** The organizer has an earlier, closed payout account whose lines are not listed. */
  hasClosedAccounts: z.boolean(),
});
export type EarningsTransactionsMeta = z.infer<
  typeof earningsTransactionsMetaSchema
>;
