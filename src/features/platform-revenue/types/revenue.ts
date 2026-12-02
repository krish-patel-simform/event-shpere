import type { BalanceStatus, PayoutStatus } from "@/src/features/earnings";

// What the admin's Platform revenue screens show. UI only for now (sample data, no API): when the
// API exists, Zod DTOs with the same fields replace these types. Money is whole cents.
//
// Where each number will come from (see docs/stripe-integration-topics.md, Part F, and the board
// "How the money moves"):
// - fees collected and returned, payment counts, volume, top organizers, the per-day chart: OUR
//   payments and refunds tables (the fee saved on each payment);
// - Stripe's processing cost: the fee on each charge's Stripe balance transaction (not known until
//   Stripe confirms the payment);
// - the platform balance, what is in transit, and the payouts to the platform bank: Stripe's
//   Balance and Payouts of the PLATFORM account;
// - "Matches Stripe": a nightly job that compares our totals with Stripe's.

/** Re-exported so the screens of this feature name them without reaching into another feature. */
export type { BalanceStatus, PayoutStatus };

export type RevenueTransaction = {
  id: string;
  occurredAt: string;
  buyer: string;
  itemKind: "event_ticket" | "session_seat";
  /** The session for a seat, otherwise the event. */
  title: string;
  eventTitle: string;
  organizerId: string;
  organizerName: string;
  kind: "payment" | "refund";
  /** What the attendee paid, signed: a refund is negative. The price plus the platform fee. */
  chargedCents: number;
  /** What goes to the organizer, signed. */
  organizerCents: number;
  /** What EventSphere keeps, signed. */
  feeCents: number;
  /** Stripe's processing cost, a negative number; null on a refund (Stripe keeps its cost). */
  stripeCostCents: number | null;
  /** The fee minus Stripe's cost, signed. */
  netCents: number;
  /** Whether the net amount has reached the platform bank. */
  paidOut: BalanceStatus;
  availableOn: string | null;
  payoutId: string | null;
};

export type PlatformPayout = {
  /** Stripe's payout id, shown shortened. */
  id: string;
  sentAt: string;
  arrivesAt: string | null;
  /** How many transactions the payout carried. */
  lineCount: number;
  amountCents: number;
  bankLabel: string;
  status: PayoutStatus;
};

export type OrganizerRevenue = {
  id: string;
  name: string;
  owner: string;
  payments: number;
  volumeCents: number;
  refunds: number;
  /** Fees collected minus fees returned. */
  feesCents: number;
  /** Those fees minus Stripe's cost. */
  netCents: number;
};

export type RevenueDay = {
  /** "2026-11-10" (a day, a week's Monday or a month's first, by `groupBy`). */
  date: string;
  count: number;
  feesCents: number;
};

export type RevenueOverview = {
  /** "1 – 30 Nov 2026" */
  rangeLabel: string;
  fee: {
    currentCents: number;
    /** A change that has been set but has not started: what it is and when. */
    scheduled: { cents: number; from: string } | null;
  };
  /** How the net revenue adds up. */
  breakdown: {
    paymentCount: number;
    feePerPaymentCents: number;
    feesCollectedCents: number;
    refundCount: number;
    feesReturnedCents: number;
    /** A positive number: what Stripe charged. */
    stripeCostCents: number;
    netCents: number;
  };
  /** A range that spans a fee change: each fee's payments and total. Null when one fee applied. */
  feeChange:
    readonly { label: string; count: number; feeCents: number }[] | null;
  volumeCents: number;
  stripe: {
    /** False when Stripe did not answer: the balance and payout figures are hidden. */
    available: boolean;
    balance: { availableCents: number; pendingCents: number } | null;
    inTransit: { amountCents: number; arrivesAt: string } | null;
    /** When Stripe was last asked. */
    asOf: string;
  };
  days: readonly RevenueDay[];
  groupBy: "day" | "week" | "month";
  topOrganizers: readonly OrganizerRevenue[];
  reconciliation: {
    status: "match" | "mismatch";
    paymentsOurs: number;
    paymentsStripe: number;
    feesOursCents: number;
    feesStripeCents: number;
    feesReturnedOursCents: number;
    feesReturnedStripeCents: number;
    /** When the nightly job last compared the two. */
    checkedAt: string;
  };
  /** A payout to the platform bank that failed and whose money is back in the Stripe balance. */
  failedPayout: PlatformPayout | null;
  transactionCount: number;
  payoutCount: number;
};

export type PlatformBalances = {
  availableCents: number;
  /** When the available money goes out in a payout. */
  availableGoesOutAt: string;
  pendingCents: number;
  inTransitCents: number;
  inTransitArrivesAt: string;
};
