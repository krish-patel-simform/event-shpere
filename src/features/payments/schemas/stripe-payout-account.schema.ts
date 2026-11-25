import { z } from "zod";

/**
 * An organizer's Stripe payout account as the API returns it. The account id is already masked
 * ("acct_1Q•••8Hx2"): the full id never leaves the server. The flags mirror
 * `organizer_payout_accounts`; the status (not started / not ready / active / restricted) is worked
 * out from them on the client, never sent. `disabledReason` is Stripe's status code
 * (e.g. requirements_past_due); the UI turns it into words.
 */
export const payoutAccountSchema = z.object({
  organizerId: z.uuid(),
  stripeAccountId: z.string().nullable(),
  detailsSubmitted: z.boolean(),
  transfersEnabled: z.boolean(),
  payoutsEnabled: z.boolean(),
  disabledReason: z.string().nullable(),
  /** ISO time the account was closed on Stripe; null while it is still connected. */
  disconnectedAt: z.iso.datetime().nullable(),
});

/** One row of the admin list: the same account, plus who the organizer is. */
export const adminPayoutAccountSchema = payoutAccountSchema.extend({
  organizationName: z.string(),
  ownerName: z.string(),
  email: z.string(),
});

// The response schemas describe what goes INSIDE `{ data }`: ok() adds the envelope, like the
// platform-fee schemas.

/** `GET`/sync of the organizer's own account: null = they have not started yet. */
export const myPayoutAccountResponseSchema = payoutAccountSchema.nullable();

export const payoutAccountListResponseSchema = z.array(
  adminPayoutAccountSchema,
);

/** What the link routes return: a single-use, short-lived Stripe URL, never stored. */
export const stripeLinkResponseSchema = z.object({ url: z.url() });

export type PayoutAccountDto = z.infer<typeof payoutAccountSchema>;
export type AdminPayoutAccountDto = z.infer<typeof adminPayoutAccountSchema>;
