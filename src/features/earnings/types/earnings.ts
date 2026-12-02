// What the organizer's Earnings screens show. UI only for now (sample data, no API): when the API
// exists, Zod DTOs with the same fields replace these types. Money is whole cents.
//
// Where each number will come from (see docs/stripe-integration-topics.md, Part F):
// - sales, refunds and the per-event table: OUR payments and refunds tables (only the price the
//   organizer receives; the platform fee is never part of it);
// - balance (available, pending, in transit): Stripe's Balance of the organizer's connected account;
// - transaction lines and their balance status: Stripe balance transactions of that account;
// - payouts and the lines inside a payout: Stripe payouts of that account.

/** A payout's life at Stripe: pending, in_transit, then paid, or failed / canceled. */
export type PayoutStatus =
  "pending" | "in_transit" | "paid" | "failed" | "canceled";

/** Where a payment's money is: held a few days, ready for the next payout, or already in the bank. */
export type BalanceStatus = "pending" | "available" | "paid_out";

/** The organizer's payout account, as far as this page needs to say it. */
export type PayoutAccountState =
  "not_connected" | "active" | "restricted" | "disconnected";

export type PayoutRow = {
  /** Stripe's payout id, shown shortened ("po_U4Qwb8…"). Also the address of the detail page. */
  id: string;
  /** ISO times. */
  sentAt: string;
  /** Expected (in transit) or actual arrival; null for a payout that never arrived. */
  arrivesAt: string | null;
  amountCents: number;
  bankLabel: string;
  status: PayoutStatus;
  /** For a failed payout: Stripe's words for why, and where the money went. */
  failureMessage: string | null;
  /**
   * How many payments and refunds the payout carried. Only known once the payout's lines are read
   * (a later step), so a live row leaves them out.
   */
  paymentCount?: number;
  refundCount?: number;
};

export type PayoutLine = {
  id: string;
  occurredAt: string;
  who: string;
  itemKind: "event_ticket" | "session_seat";
  title: string;
  eventTitle: string;
  kind: "payment" | "refund";
  /** Signed: a refund is negative. */
  amountCents: number;
};

export type PayoutDetail = {
  payout: PayoutRow;
  createdAt: string;
  sentToBankAt: string | null;
  /** The payments and refunds inside the payout; null while they cannot be read yet (a later step). */
  lines: readonly PayoutLine[] | null;
};

export type TransactionRow = {
  id: string;
  occurredAt: string;
  /** The buyer's name. */
  who: string;
  itemKind: "event_ticket" | "session_seat";
  /** The session for a seat, otherwise the event. */
  title: string;
  eventTitle: string;
  kind: "payment" | "refund";
  /** Signed: a refund is negative. The price only, never the platform fee. */
  amountCents: number;
  balance: BalanceStatus;
  /** For pending money: when it becomes available. */
  availableOn: string | null;
  /** For paid-out money: the payout that carried it. */
  payoutId: string | null;
};

export type EarningsDay = {
  /** "2026-11-10" */
  date: string;
  count: number;
  /** After refunds. Below zero when a day's refunds outweigh its sales. */
  amountCents: number;
};

export type EventEarnings = {
  id: string;
  title: string;
  tickets: number;
  seats: number;
  salesCents: number;
  refundedCents: number;
  netCents: number;
};

export type EarningsOverview = {
  account: {
    state: PayoutAccountState;
    /** "Weekly on Fridays"; null when Stripe did not tell. */
    scheduleLabel: string | null;
    /** "STRIPE TEST BANK ••0009"; null until a payout has shown which bank. */
    bankLabel: string | null;
    disconnectedOn: string | null;
    /** A new account's first payout is held: the day it can leave. */
    firstPayoutFrom: string | null;
  };
  balance: {
    availableCents: number;
    pendingCents: number;
    inTransitCents: number;
    nextPayoutAt: string | null;
    /** When Stripe was last asked. */
    asOf: string;
    /** Refunds that went out before enough sales had cleared: what the next sales repay. */
    owedToPlatformCents: number;
  };
  summary: {
    salesCents: number;
    paymentCount: number;
    refundedCents: number;
    refundCount: number;
    paidToBankCents: number;
    payoutCount: number;
  };
  days: readonly EarningsDay[];
  events: readonly EventEarnings[];
  recentPayouts: readonly PayoutRow[];
  /** The latest payout that failed and whose money has not gone out again: the banner names it. */
  failedPayout: PayoutRow | null;
};
