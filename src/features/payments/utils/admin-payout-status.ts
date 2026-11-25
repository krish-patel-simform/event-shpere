import type { AdminPayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import {
  ORGANIZER_PAYOUT_CONTENT,
  organizerPayoutStateOf,
  payoutReasonText,
  type OrganizerPayoutState,
} from "./organizer-payout-state";

/**
 * The admin list uses the SAME state as the organizer's own page (organizerPayoutStateOf), so the
 * two can never disagree about an account. Only the wording and the grouping into tabs are the
 * admin's.
 */
export const adminPayoutStateOf = (
  account: AdminPayoutAccountDto,
): OrganizerPayoutState => organizerPayoutStateOf(account);

export const ADMIN_STATE_LABEL: Record<OrganizerPayoutState, string> = {
  active: "Active",
  restricted: "Restricted",
  not_ready: "Not ready",
  verifying: "Being verified",
  not_started: "Not started",
  closed: "Disconnected",
};

/** Same colours as on the organizer's page, so one state looks the same on both. */
export const ADMIN_STATE_TONE = (state: OrganizerPayoutState) =>
  ORGANIZER_PAYOUT_CONTENT[state].tone;

/** The tabs: fewer than the states, because the three "still getting there" states share one. */
export type AdminPayoutTab =
  "all" | "active" | "restricted" | "setting_up" | "closed";

export function adminTabOf(
  state: OrganizerPayoutState,
): Exclude<AdminPayoutTab, "all"> {
  switch (state) {
    case "active":
      return "active";
    case "restricted":
      return "restricted";
    case "closed":
      return "closed";
    case "not_ready":
    case "verifying":
    case "not_started":
      return "setting_up";
  }
}

/** The two lines of the "Reason and effect" column: why, then what it means for their events. */
export function reasonAndEffect(
  account: AdminPayoutAccountDto,
  state: OrganizerPayoutState,
): { reason: string; effect: string } {
  switch (state) {
    case "active":
      return { reason: "—", effect: "Can take payments" };
    case "verifying":
      return {
        reason: "Stripe is still checking the details.",
        effect: "Payments start when Stripe is done",
      };
    case "restricted":
      return {
        reason:
          payoutReasonText(account.disabledReason) ??
          "Stripe has restricted this account.",
        effect: "New payments blocked",
      };
    case "not_ready":
      return {
        reason: "Onboarding on Stripe is not finished.",
        effect: "Cannot publish paid events",
      };
    case "not_started":
      return { reason: "No Stripe account yet.", effect: "Free events only" };
    case "closed":
      return {
        reason: "The organizer disconnected this account.",
        effect: "Payments paused",
      };
  }
}

/** How many accounts are in each tab group (every group is present, even at 0). */
export function countByTab(
  accounts: readonly AdminPayoutAccountDto[],
): Record<Exclude<AdminPayoutTab, "all">, number> {
  const counts = { active: 0, restricted: 0, setting_up: 0, closed: 0 };
  for (const account of accounts) {
    counts[adminTabOf(adminPayoutStateOf(account))] += 1;
  }
  return counts;
}
