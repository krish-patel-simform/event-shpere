import type { PayoutAccountState } from "../types/earnings";

/** The flags of an organizer_payout_accounts row that decide what the Earnings page says. */
export type PayoutAccountFlags = {
  detailsSubmitted: boolean;
  transfersEnabled: boolean;
  payoutsEnabled: boolean;
  disconnectedAt: Date | null;
};

/**
 * The state of the organizer's OPEN payout account, from our own row (Stripe stays the source of
 * truth: the row is filled from Stripe's account.updated webhook), with the same meaning as the
 * payout-account page:
 * - no open account: not_connected;
 * - paused by the organizer (`disconnected_at`): disconnected;
 * - transfers and payouts both on: active;
 * - details not finished (onboarding not completed): not_connected, so the page asks to connect;
 * - details finished but Stripe holds back transfers or payouts: restricted.
 */
export function payoutAccountState(
  open: PayoutAccountFlags | null,
): PayoutAccountState {
  if (!open) return "not_connected";
  if (open.disconnectedAt) return "disconnected";
  if (open.transfersEnabled && open.payoutsEnabled) return "active";
  if (!open.detailsSubmitted) return "not_connected";
  return "restricted";
}
