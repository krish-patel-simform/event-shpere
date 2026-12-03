import type { BalanceStatus, PayoutStatus } from "@/src/features/earnings";

// What the admin's Platform revenue screens show. UI only for now (sample data, no API): when the
// API exists, Zod DTOs with the same fields replace these types. Money is whole cents.
//
// Where each number comes from (see docs/earnings-revenue-api-guide.md and the board "How the money
// moves"), the same split as the organizer's Earnings: what OUR records say, and what STRIPE says,
// read separately so a Stripe outage never hides our figures:
// - fees collected and returned, payment counts, volume, top 3 organizers, the per-day chart: OUR
//   payments and refunds tables (the fee saved on each payment);
// - Stripe's processing cost and the net revenue: the platform's Stripe ledger (the `fee` of the
//   `charge` lines, the `application_fee` lines and their refunds);
// - the platform balance, what is in transit, the payouts to the platform bank and the Transactions
//   tab: Stripe's Balance, Payouts and Balance Transactions of the PLATFORM account;
// - the fees collected and returned and the payment and refund counts of the net revenue card:
//   Stripe's ledger too (our own counts only gate the page and fill the Payments tile).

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
  /**
   * Stripe's processing cost, a negative number; null on a refund (Stripe keeps its cost) and
   * while it is not stored yet (it needs the settlement facts, a later step).
   */
  stripeCostCents: number | null;
  /** The fee minus Stripe's cost, signed; null while the cost is not known. */
  netCents: number | null;
  /** Whether the net amount has reached the platform bank; null while that is not known. */
  paidOut: BalanceStatus | null;
  availableOn: string | null;
  payoutId: string | null;
};

export type PlatformPayout = {
  /** Stripe's payout id, shown shortened. */
  id: string;
  sentAt: string;
  arrivesAt: string | null;
  /** How many transactions the payout carried; only known once its lines are read (a later step). */
  lineCount?: number;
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
  /** Those fees minus Stripe's cost; null while the cost is not known. */
  netCents: number | null;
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
    /** A positive number: what Stripe charged; null until Stripe's own figures have arrived. */
    stripeCostCents: number | null;
    /** Stripe's net: fees kept minus Stripe's cost; null until Stripe's figures have arrived. */
    netCents: number | null;
  };
  /**
   * Where Stripe's own figures (fees, cost, net) stand: `ok` they are shown, `loading`
   * Stripe is still being asked, `unavailable` it did not answer, `too_large` the range has more
   * ledger lines than we read. Left out in the sample, where they are always known.
   */
  stripeFigures?: "ok" | "loading" | "unavailable" | "too_large";
  /**
   * What STRIPE counted and collected in the range, shown in "How it adds up" instead of
   * `breakdown`'s figures from our records. Null until Stripe has answered. Left out in the
   * sample, where `breakdown` is shown.
   */
  stripeLedger?: {
    paymentCount: number;
    refundCount: number;
    feesCollectedCents: number;
    feesReturnedCents: number;
  } | null;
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
  /** A payout to the platform bank that failed and whose money is back in the Stripe balance. */
  failedPayout: PlatformPayout | null;
};

export type PlatformBalances = {
  availableCents: number;
  /** When the available money goes out in a payout; Stripe gives no date, so it is usually null. */
  availableGoesOutAt: string | null;
  pendingCents: number;
  inTransitCents: number;
  /** When the money in transit arrives; null when nothing is in transit. */
  inTransitArrivesAt: string | null;
};
