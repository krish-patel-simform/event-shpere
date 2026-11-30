import type { PayoutAccountDto } from "../schemas/stripe-payout-account.schema";

/**
 * Where the organizer's own Stripe account stands, worked out from Stripe's flags (never stored).
 * The admin list uses this same function (admin-payout-status.ts), so the two pages cannot
 * disagree. It separates "Stripe is checking" from "Stripe needs something". `closed` means the
 * organizer disconnected (paused) the account.
 */
export type OrganizerPayoutState =
  | "not_started"
  | "not_ready"
  | "verifying"
  | "restricted"
  | "active"
  | "closed";

/** Stripe status codes that mean "wait", not "act": the organizer has nothing to fix. */
const WAITING_CODES: ReadonlySet<string> = new Set([
  "requirements_pending_verification",
  "determining_status",
]);

export function organizerPayoutStateOf(
  account: PayoutAccountDto | null,
): OrganizerPayoutState {
  if (account === null || account.stripeAccountId === null) {
    return "not_started";
  }
  if (account.disconnectedAt !== null) return "closed";
  if (!account.detailsSubmitted) return "not_ready";
  if (account.transfersEnabled && account.payoutsEnabled) return "active";
  // Submitted but not working yet: waiting on Stripe (no reason, or a "checking" code), or Stripe
  // wants something (any other code).
  if (
    account.disabledReason === null ||
    WAITING_CODES.has(account.disabledReason)
  ) {
    return "verifying";
  }
  return "restricted";
}

export type OrganizerPayoutAction =
  /** Send the organizer to Stripe's onboarding page (a new link each time). */
  | "connect"
  | "continue"
  | "fix"
  /** Ask the server to read Stripe again. */
  | "refresh"
  /** Open the organizer's own Stripe dashboard. */
  | "dashboard"
  /** Pause this Stripe account on EventSphere (after a confirmation). It can be connected again. */
  | "disconnect"
  /** Close this Stripe account for good and set up a new one (after a confirmation). */
  | "replace";

export type OrganizerPayoutContent = {
  label: string;
  tone: "success" | "warning" | "danger" | "neutral" | "brand";
  headline: string;
  body: string;
  /** The main button, if there is something to do. */
  primary: { action: OrganizerPayoutAction; label: string } | null;
  /** A quieter second button. */
  secondary: { action: OrganizerPayoutAction; label: string } | null;
};

/** Everything the status card says, in one place. */
export const ORGANIZER_PAYOUT_CONTENT: Record<
  OrganizerPayoutState,
  OrganizerPayoutContent
> = {
  not_started: {
    label: "Not connected",
    tone: "neutral",
    headline: "Connect a Stripe account to get paid",
    body: "Ticket money for your paid events goes to your own Stripe account. You enter your identity and bank details on Stripe's secure page, not on EventSphere. Free events work without it.",
    primary: { action: "connect", label: "Connect with Stripe" },
    secondary: null,
  },
  not_ready: {
    label: "Setup not finished",
    tone: "warning",
    headline: "Finish setting up your Stripe account",
    body: "Stripe still needs some details from you before your paid events can take payments. Your progress is kept: you continue where you stopped.",
    primary: { action: "continue", label: "Continue setup on Stripe" },
    secondary: { action: "refresh", label: "Refresh status" },
  },
  verifying: {
    label: "Being verified",
    tone: "brand",
    headline: "Stripe is checking your details",
    body: "You have sent everything Stripe asked for. Verification can take a little while. You do not need to do anything: this page shows the result when Stripe is done.",
    primary: { action: "refresh", label: "Refresh status" },
    secondary: null,
  },
  restricted: {
    label: "Action needed",
    tone: "danger",
    headline: "Stripe needs something from you",
    body: "Your account cannot receive money right now, so new payments for your paid events are blocked until it is fixed on Stripe.",
    primary: { action: "fix", label: "Fix on Stripe" },
    secondary: { action: "refresh", label: "Refresh status" },
  },
  active: {
    label: "Active",
    tone: "success",
    headline: "Your Stripe account is ready",
    body: "Your paid events can take payments, and the ticket money is paid out to your bank by Stripe.",
    primary: { action: "dashboard", label: "Open Stripe dashboard" },
    secondary: { action: "refresh", label: "Refresh status" },
  },
  closed: {
    label: "Disconnected",
    tone: "neutral",
    headline: "Stripe disconnected",
    body: "EventSphere no longer uses this account. Paid events have stopped taking new payments, and tickets already sold stay valid. You can connect the same account again at any time, without entering your details again.",
    primary: { action: "connect", label: "Connect Stripe again" },
    secondary: null,
  },
};

/**
 * Stripe's own reason codes, in words an organizer can act on. An unknown code gets the generic
 * sentence, so a code Stripe adds later never shows raw to the user.
 */
export function payoutReasonText(code: string | null): string | null {
  if (code === null) return null;
  if (code === "requirements_past_due") {
    return "Stripe is missing information that was due. Open Stripe to provide it.";
  }
  if (
    code === "requirements_pending_verification" ||
    code === "determining_status"
  ) {
    return "Stripe is still checking your details.";
  }
  if (code.startsWith("rejected_")) {
    return "Stripe could not approve this account. Open Stripe to see why, or contact Stripe support.";
  }
  if (code.startsWith("unsupported_")) {
    return "Stripe cannot support this kind of business or country for payouts.";
  }
  return "Stripe has restricted this account. Open Stripe to see what is needed.";
}

/** A disconnect (pause) only makes sense while an account is connected (not before, not after). */
export function canDisconnect(state: OrganizerPayoutState): boolean {
  return state !== "not_started" && state !== "closed";
}

/** Replacing needs an account to replace; a disconnected one can be replaced too. */
export function canReplace(state: OrganizerPayoutState): boolean {
  return state !== "not_started";
}
