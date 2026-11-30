import "server-only";
import type { OrganizerPayoutAccount } from "../../../db/schemas";
import type {
  AdminPayoutAccountDto,
  PayoutAccountDto,
} from "../schemas/stripe-payout-account.schema";
import type { PayoutAccountListRow } from "./payout-account.repository";

const VISIBLE_PREFIX = 7; // "acct_" + 2 characters
const VISIBLE_SUFFIX = 4;

/**
 * "acct_1QxYz...8Hx2" becomes "acct_1Q•••8Hx2": enough for an admin to find the account in the
 * Stripe dashboard, not enough to use it. A too-short id is hidden completely.
 */
export function maskStripeAccountId(id: string): string {
  if (id.length <= VISIBLE_PREFIX + VISIBLE_SUFFIX) return "acct_•••";
  return `${id.slice(0, VISIBLE_PREFIX)}•••${id.slice(-VISIBLE_SUFFIX)}`;
}

/** Picks fields one by one, so no column added to the table later leaves by accident. */
export function toPayoutAccountDto(
  row: OrganizerPayoutAccount,
): PayoutAccountDto {
  return {
    organizerId: row.organizerId,
    stripeAccountId: maskStripeAccountId(row.stripeAccountId),
    detailsSubmitted: row.detailsSubmitted,
    transfersEnabled: row.transfersEnabled,
    payoutsEnabled: row.payoutsEnabled,
    disabledReason: row.disabledReason,
    disconnectedAt: row.disconnectedAt?.toISOString() ?? null,
  };
}

export function toAdminPayoutAccountDto(
  row: PayoutAccountListRow,
): AdminPayoutAccountDto {
  return {
    organizerId: row.organizerId,
    stripeAccountId: row.stripeAccountId
      ? maskStripeAccountId(row.stripeAccountId)
      : null,
    detailsSubmitted: row.detailsSubmitted,
    transfersEnabled: row.transfersEnabled,
    payoutsEnabled: row.payoutsEnabled,
    disabledReason: row.disabledReason,
    disconnectedAt: row.disconnectedAt?.toISOString() ?? null,
    organizationName: row.organizationName,
    ownerName: `${row.firstName} ${row.lastName}`.trim(),
    email: row.email,
  };
}
