import type { PayoutAccountDto } from "../schemas/stripe-payout-account.schema";

/**
 * What the organizer's Payouts page can show. `account: null` means the organizer has not started
 * connecting Stripe. `unverified` is the API's 403 ORGANIZER_NOT_VERIFIED.
 */
export type OrganizerPayoutView =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "unverified" }
  | { kind: "account"; account: PayoutAccountDto | null };
