import "server-only";

import Stripe from "stripe";
import { env } from "../../../config/env";
import { reportFailure } from "../../../core/http/report-failure";
import {
  PAYOUT_STATUSES,
  type PayoutStatusValue,
} from "../schemas/earnings-payouts.schemas";
import type { PayoutScheduleView } from "../utils/payout-schedule-label";

/**
 * The ONLY file of earnings that calls Stripe. Three read-only calls, all made AS the organizer's
 * connected account: the SDK's `{ stripeAccount: "acct_..." }` option sends the `Stripe-Account`
 * header, so Stripe answers with THAT account's ledger instead of the platform's. The account id
 * always comes from our own `organizer_payout_accounts` rows (the service passes it in), never from
 * a request. Nothing of Stripe's own objects leaves this file: the caller gets small views. A Stripe
 * failure throws; the service decides what that means for the screen.
 *
 * Stripe's amounts are already whole cents (we use USD only), so nothing is multiplied or divided.
 */
const stripe = new Stripe(env.STRIPE_SECRET_KEY);

/** Our money is USD. A balance holds one line per currency; we read the `usd` one. */
const usdAmount = (lines: readonly { currency: string; amount: number }[]) =>
  lines.find((line) => line.currency === "usd")?.amount ?? 0;

export type BalanceView = {
  /** Can go out in the next payout. Can be below zero when refunds outran sales. */
  availableCents: number;
  /** Held for a few days (Stripe's `available_on` of each payment decides when). */
  pendingCents: number;
};

/**
 * Balance API: `GET /v1/balance` (SDK `stripe.balance.retrieve`).
 * https://docs.stripe.com/api/balance/balance_retrieve
 *
 * Why Stripe and not our tables: only Stripe knows when a payment clears and what already went out
 * in a payout. Fields read:
 * - `available[]`: money ready for the next payout, one entry per currency (`amount` in cents).
 * - `pending[]`: money not available yet, same shape.
 * Fields ignored: `connect_reserved`, `instant_available`, `livemode`, `refund_and_dispute_prefunding`.
 */
export async function retrieveBalance(accountId: string): Promise<BalanceView> {
  const balance = await stripe.balance.retrieve(
    {},
    { stripeAccount: accountId },
  );
  return {
    availableCents: usdAmount(balance.available),
    pendingCents: usdAmount(balance.pending),
  };
}

export type PayoutsSummaryView = {
  /** Payouts sent that have not reached the bank yet: status `pending` or `in_transit`. */
  inTransitCents: number;
  /** "STRIPE TEST BANK ••0009" from the newest payout that names a bank; null if none does. */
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

/**
 * Payouts API: `GET /v1/payouts` (SDK `stripe.payouts.list`).
 * https://docs.stripe.com/api/payouts/list
 *
 * Why: "in transit" is not in the Balance (money in a payout has already left `available`), so it
 * can only be seen by looking at the payouts. The list can filter `status` only by `pending`,
 * `paid`, `failed` and `canceled`; `in_transit` is not a filter value, so we ask for the newest 20
 * (a payout still on its way is always among the newest) and pick them out here. One list call
 * also gives the bank, because `expand: ["data.destination"]` swaps the bank's id for the bank.
 * Fields read:
 * - `status`: `pending` (scheduled) or `in_transit` (sent) means the money is on its way.
 * - `amount`: cents.
 * - `destination` (expanded): the bank account, from which we show `bank_name` and `last4`.
 * Fields ignored here (used by the payouts list in the next step): `arrival_date`, `failure_code`,
 * `failure_message`, `automatic`, `method`, `type`, `balance_transaction`.
 */
export async function listPayoutsSummary(
  accountId: string,
): Promise<PayoutsSummaryView> {
  const page = await stripe.payouts.list(
    { limit: 20, expand: ["data.destination"] },
    { stripeAccount: accountId },
  );
  const inTransitCents = page.data
    .filter(
      (payout) => payout.status === "pending" || payout.status === "in_transit",
    )
    .reduce((sum, payout) => sum + payout.amount, 0);
  const bankLabel =
    page.data
      .map((payout) => destinationLabel(payout.destination))
      .find((label) => label !== null) ?? null;
  return { inTransitCents, bankLabel };
}

/** A payout as the service needs it: no Stripe object, no account id, no bank id. */
export type PayoutView = {
  id: string;
  status: PayoutStatusValue;
  amountCents: number;
  createdAt: Date;
  /** Null for a payout that never arrived (failed, canceled). */
  arrivesAt: Date | null;
  bankLabel: string | null;
  /** Stripe's short reason word; the service turns it into OUR sentence. Never sent to the browser. */
  failureCode: string | null;
};

/** Stripe's times are unix SECONDS. */
const fromUnix = (seconds: number) => new Date(seconds * 1000);

function toPayoutView(payout: Stripe.Payout): PayoutView | null {
  const status = PAYOUT_STATUSES.find((known) => known === payout.status);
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
    failureCode: payout.failure_code,
  };
}

/**
 * The views of a list of Stripe payouts. A payout with a status we do not know is still left out
 * (a wrong status on screen is worse than a missing row), but it is reported: otherwise a page
 * would show fewer rows than it should, with nobody told. Only the id and the status are
 * reported, never the amount or the bank.
 */
function toPayoutViews(payouts: readonly Stripe.Payout[]): PayoutView[] {
  return payouts.flatMap((payout) => {
    const view = toPayoutView(payout);
    if (!view) {
      reportFailure(
        `[earnings] payout ${payout.id} skipped, unknown status "${payout.status}":`,
        new Error("Unknown payout status"),
      );
    }
    return view ?? [];
  });
}

/**
 * Payouts API again, for the Payouts tab: `GET /v1/payouts` (SDK `stripe.payouts.list`), newest
 * first, read page after page (`autoPagingToArray`, 100 per page) up to `max`. Stripe lists by
 * cursor only, with no total and no numbered pages, so the service reads the organizer's payouts
 * and pages them itself. `truncated` says there were more than `max` (the newest are the ones kept).
 * https://docs.stripe.com/api/payouts/list
 *
 * No filter is sent to Stripe: the page needs the total and the count of ALL payouts anyway, and
 * Stripe cannot filter `in_transit`, so the service filters by status and period in memory.
 * Fields read per payout:
 * - `id` (`po_...`), `status`, `amount` (cents);
 * - `created` (unix SECONDS): when it was sent; `arrival_date` (unix SECONDS): when it arrives;
 * - `failure_code`: why a failed payout failed;
 * - `destination` (expanded): the bank, for the label.
 * Fields ignored: `automatic`, `method`, `type`, `balance_transaction`, `reconciliation_status`,
 * `failure_message` (developer text, never shown), `failure_balance_transaction`.
 */
export async function listPayouts(
  accountId: string,
  opts: { max: number },
): Promise<{ payouts: PayoutView[]; truncated: boolean }> {
  const all = await stripe.payouts
    .list(
      { limit: 100, expand: ["data.destination"] },
      { stripeAccount: accountId },
    )
    .autoPagingToArray({ limit: opts.max + 1 });
  return {
    truncated: all.length > opts.max,
    payouts: toPayoutViews(all.slice(0, opts.max)),
  };
}

/**
 * Payouts API for the Payouts tab: ONE page of `GET /v1/payouts` (SDK `stripe.payouts.list`), newest
 * first, as the organizer's connected account (`stripeAccount`), one Stripe call per page. This is
 * Stripe's own cursor paging passed straight through:
 * - `startingAfter` (`starting_after`): the page of payouts OLDER than that payout (the next page);
 * - `endingBefore` (`ending_before`): the page of payouts NEWER than that payout (the previous page);
 * - neither: the newest page. They cannot be combined.
 * `has_more` says whether more payouts exist in the direction asked for. Stripe keeps no state
 * between calls: the cursor is the only memory. There is no total and no page numbers.
 * https://docs.stripe.com/api/payouts/list
 *
 * Filters sent to Stripe: `status` and `created` (unix SECONDS, `gte`/`lt`). The docs list `status`
 * as `pending`, `paid`, `failed` or `canceled`; Stripe also accepted `in_transit` without an error
 * when tried on the test account, but there was no payout to prove that it filters correctly
 * (unverified: try it with a payout in transit).
 * Fields read per payout: those of `listPayouts` above.
 */
export async function listPayoutsPage(
  accountId: string,
  opts: {
    from?: Date;
    to?: Date;
    status?: PayoutStatusValue;
    limit: number;
    startingAfter?: string;
    endingBefore?: string;
  },
): Promise<{ payouts: PayoutView[]; hasMore: boolean }> {
  const created = {
    ...(opts.from ? { gte: Math.floor(opts.from.getTime() / 1000) } : {}),
    ...(opts.to ? { lt: Math.floor(opts.to.getTime() / 1000) } : {}),
  };
  const page = await stripe.payouts.list(
    {
      limit: opts.limit,
      expand: ["data.destination"],
      ...(opts.status ? { status: opts.status } : {}),
      ...(Object.keys(created).length > 0 ? { created } : {}),
      ...(opts.startingAfter ? { starting_after: opts.startingAfter } : {}),
      ...(opts.endingBefore ? { ending_before: opts.endingBefore } : {}),
    },
    { stripeAccount: accountId },
  );
  return {
    hasMore: page.has_more,
    payouts: toPayoutViews(page.data),
  };
}

/**
 * Payouts API: `GET /v1/payouts/:id` (SDK `stripe.payouts.retrieve`).
 * https://docs.stripe.com/api/payouts/retrieve
 *
 * This is also the OWNERSHIP check. The call is made as ONE of the organizer's accounts
 * (`stripeAccount`), and a payout that belongs to a different account is answered "No such
 * payout" (`resource_missing`), exactly as if it did not exist. So an id taken from the address
 * bar can only ever return a payout of the signed-in organizer's own account. Returns null for
 * `resource_missing`; any other failure throws. Fields read: those of `listPayouts` above.
 */
export async function retrievePayout(
  accountId: string,
  payoutId: string,
): Promise<PayoutView | null> {
  try {
    const payout = await stripe.payouts.retrieve(
      payoutId,
      { expand: ["destination"] },
      { stripeAccount: accountId },
    );
    return toPayoutView(payout);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return null;
    }
    throw error;
  }
}

/** One line of the organizer's own ledger, as the service needs it: no Stripe object, no account id. */
export type LedgerLineView = {
  id: string;
  /** Stripe's type name: `payment`, `payment_refund`, `payout`, ... */
  type: string;
  amountCents: number;
  /** What the platform kept on this line (EventSphere's fee), never negative. */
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

/**
 * Balance Transactions API: `GET /v1/balance_transactions` (SDK `stripe.balanceTransactions.list`),
 * made AS the organizer's connected account (`stripeAccount`): ONE page of THEIR ledger, newest
 * first. Stripe's own cursor paging, passed straight through, one Stripe call per page:
 * - `startingAfter` (`starting_after`): the page of lines OLDER than that line (the next page);
 * - `endingBefore` (`ending_before`): the page of lines NEWER than that line (the previous page);
 * - neither: the newest page. They cannot be combined.
 * `has_more` says whether more lines exist in the direction asked for. Stripe keeps no state
 * between calls: the cursor is the only memory. There is no total and no search.
 * https://docs.stripe.com/api/balance_transactions/list
 *
 * On a destination payment the organizer's line has `amount` = the whole charge, `fee` = OUR
 * platform fee and `net` = amount - fee, which is the organizer's money (measured in test mode).
 *
 * Fields read per line: `id` (`txn_...`), `type`, `amount`, `fee`, `net` (cents), `status`
 * (`pending` or `available`), `available_on` and `created` (unix SECONDS).
 * Fields ignored: `source`, `description`, `fee_details`, `exchange_rate`, `reporting_category`.
 */
export async function listLedgerPage(
  accountId: string,
  opts: {
    from?: Date;
    type?: string;
    limit: number;
    startingAfter?: string;
    endingBefore?: string;
  },
): Promise<{ lines: LedgerLineView[]; hasMore: boolean }> {
  const page = await stripe.balanceTransactions.list(
    {
      currency: "usd",
      limit: opts.limit,
      ...(opts.from
        ? { created: { gte: Math.floor(opts.from.getTime() / 1000) } }
        : {}),
      ...(opts.type ? { type: opts.type } : {}),
      ...(opts.startingAfter ? { starting_after: opts.startingAfter } : {}),
      ...(opts.endingBefore ? { ending_before: opts.endingBefore } : {}),
    },
    { stripeAccount: accountId },
  );
  return { hasMore: page.has_more, lines: page.data.map(toLedgerLine) };
}

/**
 * Balance Settings API: `GET /v1/balance_settings` (SDK `stripe.balanceSettings.retrieve`).
 * https://docs.stripe.com/connect/manage-payout-schedule
 *
 * Why: for Accounts v2 the payout schedule lives here (not on the account object). Fields read:
 * - `payments.payouts.schedule.interval`: `manual`, `daily`, `weekly` or `monthly`.
 * - `payments.payouts.schedule.weekly_payout_days`: only for weekly, e.g. ["friday"].
 * - `payments.payouts.schedule.monthly_payout_days`: only for monthly, e.g. [5].
 * Not read: `delay_days` (how long a payment is held), `minimum_balance_by_currency`,
 * `statement_descriptor`, `status`.
 */
export async function retrievePayoutSchedule(
  accountId: string,
): Promise<PayoutScheduleView | null> {
  const settings = await stripe.balanceSettings.retrieve(
    {},
    { stripeAccount: accountId },
  );
  const schedule = settings.payments?.payouts?.schedule;
  if (!schedule) return null;
  return {
    interval: schedule.interval,
    weeklyDays: schedule.weekly_payout_days ?? [],
    monthlyDays: schedule.monthly_payout_days ?? [],
  };
}
