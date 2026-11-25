import type { PayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import type { OrganizerPayoutView } from "../types/organizer-payout-view";

// Examples of each state of the organizer Payout account page. The page itself now reads the real
// API (step 8b); these remain as fixtures for the panel's tests.

const ORGANIZER_ID = "00000000-0000-4000-8000-0000000000aa";

const account = (over: Partial<PayoutAccountDto>): PayoutAccountDto => ({
  organizerId: ORGANIZER_ID,
  stripeAccountId: "acct_1Q•••8Hx2",
  detailsSubmitted: true,
  transfersEnabled: true,
  payoutsEnabled: true,
  disabledReason: null,
  disconnectedAt: null,
  ...over,
});

/** Each way the page can look, so a preview picker (marked Static) lets a reviewer see them. */
export type PayoutScenarioKey =
  | "not_started"
  | "not_ready"
  | "verifying"
  | "restricted"
  | "active"
  | "closed"
  | "unverified"
  | "loading"
  | "error";

export const PAYOUT_SCENARIOS: Record<
  PayoutScenarioKey,
  { label: string; view: OrganizerPayoutView }
> = {
  not_started: {
    label: "Not connected",
    view: { kind: "account", account: null },
  },
  not_ready: {
    label: "Setup not finished",
    view: {
      kind: "account",
      account: account({
        detailsSubmitted: false,
        transfersEnabled: false,
        payoutsEnabled: false,
        disabledReason: "requirements_past_due",
      }),
    },
  },
  verifying: {
    label: "Being verified",
    view: {
      kind: "account",
      account: account({ transfersEnabled: false, payoutsEnabled: false }),
    },
  },
  restricted: {
    label: "Action needed",
    view: {
      kind: "account",
      account: account({
        transfersEnabled: false,
        payoutsEnabled: false,
        disabledReason: "requirements_past_due",
      }),
    },
  },
  active: { label: "Active", view: { kind: "account", account: account({}) } },
  closed: {
    label: "Disconnected",
    view: {
      kind: "account",
      account: account({
        transfersEnabled: false,
        payoutsEnabled: false,
        disconnectedAt: "2026-11-20T10:00:00.000Z",
      }),
    },
  },
  unverified: { label: "Not verified", view: { kind: "unverified" } },
  loading: { label: "Loading", view: { kind: "loading" } },
  error: { label: "Error", view: { kind: "error" } },
};

export const PAYOUT_SCENARIO_ORDER: readonly PayoutScenarioKey[] = [
  "not_started",
  "not_ready",
  "verifying",
  "restricted",
  "active",
  "closed",
  "unverified",
  "loading",
  "error",
];
