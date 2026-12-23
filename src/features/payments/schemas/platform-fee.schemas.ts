import { z } from "zod";

// Money is an integer in cents, like everywhere else (docs/payments-schema.md).

/** Paid events are USD only for now (a US Stripe account), so the fee is too. The client never sends a currency. */
export const PLATFORM_FEE_CURRENCY = "USD";

/**
 * The most a fee may be: $1,000. A guard against a typo (typing dollars where cents are
 * expected, so 5000 instead of 50): the fee is charged on every ticket.
 */
export const PLATFORM_FEE_MAX_AMOUNT = 100_000;

/** current = in force now, scheduled = starts later, past = replaced by a newer row. */
export const platformFeeStatuses = ["current", "scheduled", "past"] as const;
export type PlatformFeeStatus = (typeof platformFeeStatuses)[number];

//* POST /api/admin/platform-fee: an admin sets a new fee. Rows are never edited, only added.
// No id, currency or createdBy here: the server sets them, never the client.
export const createPlatformFeeBodySchema = z.object({
  // 0 is allowed: it switches the fee off.
  feeAmount: z
    .number("Fee must be a number")
    .int("Fee must be a whole number of cents")
    .min(0, "Fee cannot be negative")
    .max(
      PLATFORM_FEE_MAX_AMOUNT,
      `Fee cannot be above ${PLATFORM_FEE_MAX_AMOUNT} cents ($${PLATFORM_FEE_MAX_AMOUNT / 100})`,
    ),
  // Left out = takes effect now. Given = scheduled; the service refuses a time in the past.
  effectiveFrom: z.iso.datetime({ offset: true }).optional(),
});
export type CreatePlatformFeeBody = z.infer<typeof createPlatformFeeBodySchema>;

//* DELETE /api/admin/platform-fee/{feeId}
export const getPlatformFeeParam = z.object({
  feeId: z.uuid("Fee id must be a valid id"),
});

//* One fee row as the API shows it. No row id of the admin, only their name.
export const platformFeeSchema = z.object({
  id: z.uuid(),
  currency: z.string().length(3),
  feeAmount: z.number().int().min(0),
  effectiveFrom: z.iso.datetime(),
  status: z.enum(platformFeeStatuses),
  createdAt: z.iso.datetime(),
  // Null when the admin who set it was deleted.
  createdByName: z.string().nullable(),
});
export type PlatformFeeDto = z.infer<typeof platformFeeSchema>;

//* GET /api/platform-fee (public): only the fee in force now, for the pages that explain what a
// ticket costs. Nothing about who set it or about other fees. Null before the first fee is set.
export const currentPlatformFeeSchema = z.object({
  currency: z.string().length(3),
  feeAmount: z.number().int().min(0),
  effectiveFrom: z.iso.datetime(),
});
export const currentPlatformFeeResponseSchema =
  currentPlatformFeeSchema.nullable();
export type CurrentPlatformFeeDto = z.infer<typeof currentPlatformFeeSchema>;

//* GET /api/admin/platform-fee?page&pageSize: one page of the fee history, newest first. The
// answer is `{ data: [fee rows of the page], meta }`; `meta` also carries the two fees the page's
// summary needs whatever page is shown (the one in force, and the next scheduled change), so the
// summary never has to read the whole history.

/** The page sizes the history offers. */
export const PLATFORM_FEE_PAGE_SIZES = [5, 10, 25] as const;

export const platformFeeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine(
      (size) => PLATFORM_FEE_PAGE_SIZES.some((allowed) => allowed === size),
      { message: "Page size must be 5, 10 or 25" },
    )
    .default(PLATFORM_FEE_PAGE_SIZES[0]),
});
export type PlatformFeeListQuery = z.infer<typeof platformFeeListQuerySchema>;

/** The rows of the page. */
export const platformFeeListResponseSchema = z.array(platformFeeSchema);

export const platformFeeListMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  /** Every fee row there is, not just this page. */
  total: z.number().int().min(0),
  // Null before the first fee is set: until then, paying for a ticket is refused.
  current: platformFeeSchema.nullable(),
  /** The scheduled change that starts first; null when none is scheduled. */
  next: platformFeeSchema.nullable(),
});
export type PlatformFeeListMeta = z.infer<typeof platformFeeListMetaSchema>;

/** What the service answers and the client receives: the page's rows and their meta. */
export type PlatformFeeListDto = {
  items: PlatformFeeDto[];
  meta: PlatformFeeListMeta;
};

export const createPlatformFeeResponseSchema = platformFeeSchema;
