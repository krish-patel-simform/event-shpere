import type { StripeAccount } from "./stripe-connect.gateway";

/** What we keep from Stripe's v2 account: the flags of organizer_payout_accounts. */
export type PayoutAccountSnapshot = {
  transfersEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  /** Stripe's status code (e.g. requirements_past_due) while transfers are not active. */
  disabledReason: string | null;
  closed: boolean;
};

/**
 * The one place that turns a Stripe v2 account into our flags. Stripe stays the source of truth:
 * this only reads it, so the webhook, the return page and the status route all share it.
 */
export function toPayoutAccountSnapshot(
  account: StripeAccount,
): PayoutAccountSnapshot {
  const balance =
    account.configuration?.recipient?.capabilities?.stripe_balance;
  const transfers = balance?.stripe_transfers;
  const payouts = balance?.payouts;

  // v2 has no "details_submitted". Submitted = nothing the user must do NOW: a requirement that
  // waits on the user and is due now or overdue. One that is only "eventually due" (asked later,
  // often optional) does not count, or an account that already works would look unfinished.
  const entries = account.requirements?.entries ?? [];
  const detailsSubmitted = !entries.some(
    (entry) =>
      entry.awaiting_action_from === "user" &&
      (entry.minimum_deadline.status === "currently_due" ||
        entry.minimum_deadline.status === "past_due"),
  );

  const transfersEnabled = transfers?.status === "active";

  return {
    transfersEnabled,
    payoutsEnabled: payouts?.status === "active",
    detailsSubmitted,
    disabledReason: transfersEnabled
      ? null
      : (transfers?.status_details[0]?.code ?? null),
    closed: account.closed === true,
  };
}
