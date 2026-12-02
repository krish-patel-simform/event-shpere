import "server-only";

import Stripe from "stripe";
import { env } from "../../../config/env";
import {
  PLATFORM_PAYOUT_STATUSES,
  type PlatformPayoutDto,
} from "../schemas/revenue-payouts.schemas";

/**
 * The ONLY file of platform-revenue that calls Stripe. Read-only calls (balance, payouts and the
 * balance transactions), all made as the PLATFORM itself: with no `stripeAccount` option the SDK
 * sends no `Stripe-Account` header, so Stripe answers with EventSphere's own ledger (the
 * organizers' ledgers are separate and are read by the earnings feature with their account id).
 * Nothing of Stripe's own objects leaves this file: the caller gets small views. A Stripe failure
 * throws; the service decides what that means.
 *
 * Stripe's amounts are already whole cents (we use USD only), so nothing is multiplied or divided.
 */
const stripe = new Stripe(env.STRIPE_SECRET_KEY);

/** A balance holds one line per currency; we read the `usd` one. */
const usdAmount = (lines: readonly { currency: string; amount: number }[]) =>
  lines.find((line) => line.currency === "usd")?.amount ?? 0;

export type PlatformBalanceView = {
  /** Ready for the next payout. Can be below zero (refunds and costs higher than the fees). */
  availableCents: number;
  /** Held for a few days. Can be below zero too (a refund of a payment still pending). */
  pendingCents: number;
};

/**
 * Balance API: `GET /v1/balance` (SDK `stripe.balance.retrieve()`), no account header.
 * https://docs.stripe.com/api/balance/balance_retrieve
 *
 * Why Stripe and not our tables: only Stripe knows when each payment clears, what Stripe charged
 * for processing and what already left in a payout. Fields read:
 * - `available[]`: money ready for the next payout, one entry per currency (`amount` in cents);
 * - `pending[]`: money not available yet, same shape.
 * Fields ignored: `connect_reserved`, `instant_available`, `livemode`, `refund_and_dispute_prefunding`.
 */
export async function retrieveBalance(): Promise<PlatformBalanceView> {
  const balance = await stripe.balance.retrieve();
  return {
    availableCents: usdAmount(balance.available),
    pendingCents: usdAmount(balance.pending),
  };
}

export type PlatformPayoutView = {
  id: string;
  status: PlatformPayoutDto["status"];
  amountCents: number;
  createdAt: Date;
  /** Null for a payout that never arrived (failed, canceled). */
  arrivesAt: Date | null;
  bankLabel: string | null;
};

/** A bank or card the payout went to, as one short label ("HDFC Bank ••4821"). */
function destinationLabel(
  destination: Stripe.Payout["destination"],
): string | null {
  if (!destination || typeof destination === "string") return null;
  // A bank or card that was removed from the account has only an id and `deleted: true`.
  if ("deleted" in destination && destination.deleted) return null;
  if (destination.object === "bank_account") {
    return `${destination.bank_name ?? "Bank"} ••${destination.last4}`;
  }
  if (destination.object === "card") {
    return `${destination.brand} ••${destination.last4}`;
  }
  return null;
}

/** Stripe's times are unix SECONDS. */
const fromUnix = (seconds: number) => new Date(seconds * 1000);

function toPayoutView(payout: Stripe.Payout): PlatformPayoutView | null {
  const status = PLATFORM_PAYOUT_STATUSES.find(
    (known) => known === payout.status,
  );
  // A status we do not know (Stripe added one): left out rather than shown wrongly.
  if (!status) return null;
  return {
    id: payout.id,
    status,
    amountCents: payout.amount,
    createdAt: fromUnix(payout.created),
    arrivesAt:
      status === "failed" || status === "canceled"
        ? null
        : fromUnix(payout.arrival_date),
    bankLabel: destinationLabel(payout.destination),
  };
}

/**
 * Payouts API: `GET /v1/payouts` (SDK `stripe.payouts.list`), no account header, newest first, read
 * page after page (`autoPagingToArray`, 100 per page) up to `max`. These are the transfers from
 * EventSphere's Stripe balance to the platform bank. Only the balance read uses this (the newest
 * few, for money in transit and a failed payout); the Payouts tab uses `listPayoutsPage`.
 * `truncated` says there were more than `max` (the newest are the ones kept).
 * https://docs.stripe.com/api/payouts/list
 *
 * Fields read per payout:
 * - `id` (`po_...`), `status`, `amount` (cents);
 * - `created` (unix SECONDS): when it was sent; `arrival_date` (unix SECONDS): when it arrives;
 * - `destination` (expanded with `data.destination`): the bank, for the label.
 * Fields ignored: `failure_code`, `failure_message`, `automatic`, `method`, `type`,
 * `balance_transaction`, `reconciliation_status`.
 */
export async function listPayouts(opts: {
  max: number;
}): Promise<{ payouts: PlatformPayoutView[]; truncated: boolean }> {
  const all = await stripe.payouts
    .list({ limit: 100, expand: ["data.destination"] })
    .autoPagingToArray({ limit: opts.max + 1 });
  return {
    truncated: all.length > opts.max,
    payouts: all
      .slice(0, opts.max)
      .flatMap((payout) => toPayoutView(payout) ?? []),
  };
}

/** The moment as Stripe wants it: unix SECONDS. */
const toUnix = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * Payouts API again, for the Payouts tab: `GET /v1/payouts` (SDK `stripe.payouts.list`), no account
 * header: ONE page of the payouts to the platform bank, newest first, one Stripe call per page.
 * This is Stripe's own cursor paging, passed straight through:
 * - `startingAfter` (`starting_after`): the page of payouts OLDER than that payout (the next page);
 * - `endingBefore` (`ending_before`): the page of payouts NEWER than that payout (the previous page);
 * - neither: the newest page. They cannot be combined.
 * `has_more` says whether more payouts exist in the direction asked for. Stripe keeps no state
 * between calls: the cursor is the only memory. There is no total and no count.
 * https://docs.stripe.com/api/payouts/list
 *
 * Filters sent to Stripe: `created` (unix SECONDS, [from, to)) and `status`. The documented status
 * values are `pending`, `paid`, `failed` and `canceled`; `in_transit` is not documented as a filter
 * value. Stripe accepted `status=in_transit` without an error when tried, but the platform account
 * had NO payouts at that time, so whether it really filters is UNVERIFIED: check it once a payout
 * is in transit.
 *
 * Fields read per payout: `id` (`po_...`), `status`, `amount` (cents), `created` and `arrival_date`
 * (unix SECONDS), `destination` (expanded with `data.destination`): the bank, for the label.
 * Fields ignored: `failure_code`, `failure_message`, `automatic`, `method`, `type`,
 * `balance_transaction`, `reconciliation_status`.
 */
export async function listPayoutsPage(opts: {
  from: Date;
  to: Date;
  status?: string;
  limit: number;
  startingAfter?: string;
  endingBefore?: string;
}): Promise<{ payouts: PlatformPayoutView[]; hasMore: boolean }> {
  const page = await stripe.payouts.list({
    created: { gte: toUnix(opts.from), lt: toUnix(opts.to) },
    limit: opts.limit,
    expand: ["data.destination"],
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.startingAfter ? { starting_after: opts.startingAfter } : {}),
    ...(opts.endingBefore ? { ending_before: opts.endingBefore } : {}),
  });
  return {
    hasMore: page.has_more,
    payouts: page.data.flatMap((payout) => toPayoutView(payout) ?? []),
  };
}

export type LedgerLineView = {
  id: string;
  /** Stripe's type name, e.g. `charge`, `application_fee`. */
  type: string;
  amountCents: number;
  /** Stripe's processing cost on this line. */
  feeCents: number;
  netCents: number;
  status: "pending" | "available";
  availableOn: Date;
  createdAt: Date;
};

function toLedgerLine(line: Stripe.BalanceTransaction): LedgerLineView {
  return {
    id: line.id,
    type: line.type,
    amountCents: line.amount,
    feeCents: line.fee,
    netCents: line.net,
    status: line.status === "pending" ? "pending" : "available",
    availableOn: fromUnix(line.available_on),
    createdAt: fromUnix(line.created),
  };
}

/** The filters shared by the two ledger reads: USD lines created in [from, to), optionally one type. */
function ledgerFilter(opts: { from: Date; to: Date; type?: string }) {
  return {
    currency: "usd",
    created: { gte: toUnix(opts.from), lt: toUnix(opts.to) },
    ...(opts.type ? { type: opts.type } : {}),
  };
}

/**
 * Balance Transactions API: `GET /v1/balance_transactions` (SDK `stripe.balanceTransactions.list`),
 * no account header: ONE page of the platform's ledger, newest first. This is Stripe's own cursor
 * paging, passed straight through, one Stripe call per page:
 * - `startingAfter` (`starting_after`): the page of lines OLDER than that line (the next page);
 * - `endingBefore` (`ending_before`): the page of lines NEWER than that line (the previous page);
 * - neither: the newest page. They cannot be combined.
 * `has_more` says whether more lines exist in the direction asked for. Stripe keeps no state
 * between calls: the cursor is the only memory. There is no total and no search.
 * https://docs.stripe.com/api/balance_transactions/list
 *
 * Fields read per line: `id` (`txn_...`), `type`, `amount`, `fee`, `net` (cents), `status`
 * (`pending` or `available`), `available_on` and `created` (unix SECONDS).
 * Fields ignored: `source`, `description`, `fee_details`, `exchange_rate`, `reporting_category`.
 */
export async function listLedgerPage(opts: {
  from: Date;
  to: Date;
  type?: string;
  limit: number;
  startingAfter?: string;
  endingBefore?: string;
}): Promise<{ lines: LedgerLineView[]; hasMore: boolean }> {
  const page = await stripe.balanceTransactions.list({
    ...ledgerFilter(opts),
    limit: opts.limit,
    ...(opts.startingAfter ? { starting_after: opts.startingAfter } : {}),
    ...(opts.endingBefore ? { ending_before: opts.endingBefore } : {}),
  });
  return { hasMore: page.has_more, lines: page.data.map(toLedgerLine) };
}

export type LedgerTotal = {
  count: number;
  amountCents: number;
  feeCents: number;
  /** True when there were more than `max` lines: the sums then cover only the newest `max`. */
  truncated: boolean;
};

/**
 * The same list as `listLedgerPage`, but read page after page (`autoPagingToArray`, 100 per page)
 * up to `max` lines of ONE type, and added up: how many, their amounts and Stripe's cost on them.
 * The caller must not use the sums when `truncated` is true.
 */
export async function sumLedger(opts: {
  from: Date;
  to: Date;
  type: string;
  max: number;
}): Promise<LedgerTotal> {
  const all = await stripe.balanceTransactions
    .list({ ...ledgerFilter(opts), limit: 100 })
    .autoPagingToArray({ limit: opts.max + 1 });
  const lines = all.slice(0, opts.max);
  return {
    count: lines.length,
    amountCents: lines.reduce((sum, line) => sum + line.amount, 0),
    feeCents: lines.reduce((sum, line) => sum + line.fee, 0),
    truncated: all.length > opts.max,
  };
}
