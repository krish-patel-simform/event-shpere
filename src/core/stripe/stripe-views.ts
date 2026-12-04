import "server-only";

import type Stripe from "stripe";
import type { PayoutScheduleView } from "./payout-schedule-label";
import type { UpdatePayoutScheduleBody } from "./payout-schedule.schemas";

/**
 * The small pieces every Stripe READ gateway needs: amounts, times, bank labels, ledger lines and
 * the cursor options. Shared by the organizer's gateway (earnings, called AS a connected account)
 * and the platform's gateway (platform-revenue, called as EventSphere itself), so the two cannot
 * drift. Nothing here calls Stripe and nothing here builds a client: each gateway keeps its own
 * calls and its own `stripeAccount` option. Only `import type` from "stripe", so no SDK is loaded.
 */

/** Our money is USD. A balance holds one line per currency; we read the `usd` one. */
export const usdAmount = (
  lines: readonly { currency: string; amount: number }[],
): number => lines.find((line) => line.currency === "usd")?.amount ?? 0;

/** Stripe's times are unix SECONDS. */
export const fromUnix = (seconds: number): Date => new Date(seconds * 1000);

/** The moment as Stripe wants it: unix SECONDS. */
export const toUnix = (date: Date): number => Math.floor(date.getTime() / 1000);

/** A bank or card the payout went to, as one short label ("HDFC Bank ••4821"). */
export function destinationLabel(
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

/** The fields every payout view has, whichever ledger it came from. */
export type PayoutViewBase<Status extends string> = {
  id: string;
  status: Status;
  amountCents: number;
  createdAt: Date;
  /** Null for a payout that never arrived (failed, canceled). */
  arrivesAt: Date | null;
  bankLabel: string | null;
};

/**
 * The common part of a payout view. The caller decides which statuses it knows (it passes the one it
 * found) and adds the fields only it needs. No Stripe object, no account id, no bank id.
 */
export function toPayoutViewBase<Status extends string>(
  payout: Stripe.Payout,
  status: Status,
): PayoutViewBase<Status> {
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

/** One line of a Stripe ledger as a service needs it: no Stripe object, no account id. */
export type LedgerLineView = {
  id: string;
  /** Stripe's type name: `payment`, `payment_refund`, `charge`, `application_fee`, `payout`, ... */
  type: string;
  amountCents: number;
  /**
   * Stripe's `fee` on this line. On an organizer's line it is what the platform kept (EventSphere's
   * fee); on the platform's own ledger it is Stripe's processing cost.
   */
  feeCents: number;
  netCents: number;
  status: "pending" | "available";
  availableOn: Date;
  createdAt: Date;
};

export function toLedgerLineView(
  line: Stripe.BalanceTransaction,
): LedgerLineView {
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
 * The payout schedule out of a Balance Settings object (`GET /v1/balance_settings`): the interval
 * (`manual`, `daily`, `weekly`, `monthly`) and the days it names. Null when Stripe sent no schedule.
 * Shared by the organizer's gateway (called AS a connected account) and the platform's (called as
 * EventSphere itself): the object has the same shape for both.
 */
export function toPayoutScheduleView(
  settings: Stripe.BalanceSettings,
): PayoutScheduleView | null {
  const schedule = settings.payments?.payouts?.schedule;
  if (!schedule) return null;
  return {
    interval: schedule.interval,
    weeklyDays: schedule.weekly_payout_days ?? [],
    monthlyDays: schedule.monthly_payout_days ?? [],
  };
}

/**
 * The body of `POST /v1/balance_settings` for "pay out daily / weekly on X / monthly on the Nth".
 * Only the schedule is sent: nothing else of the settings (hold days, minimum balance) is touched.
 * Each interval sends only its own day, so switching from weekly to daily leaves no stale day.
 */
export function toScheduleUpdateParams(
  input: UpdatePayoutScheduleBody,
): Stripe.BalanceSettingsUpdateParams {
  switch (input.interval) {
    case "daily":
      return { payments: { payouts: { schedule: { interval: "daily" } } } };
    case "weekly":
      return {
        payments: {
          payouts: {
            schedule: {
              interval: "weekly",
              weekly_payout_days: [input.weeklyDay],
            },
          },
        },
      };
    case "monthly":
      return {
        payments: {
          payouts: {
            schedule: {
              interval: "monthly",
              monthly_payout_days: [input.monthlyDay],
            },
          },
        },
      };
  }
}

/**
 * Stripe's own cursor paging, passed straight through: `startingAfter` is the page of rows OLDER
 * than that row (the next page), `endingBefore` the page of rows NEWER than it (the previous page),
 * neither is the newest page. They cannot be combined. A cursor that is not set is left out of the
 * request, not sent as `undefined`.
 */
export function cursorParams(opts: {
  startingAfter?: string;
  endingBefore?: string;
}): { starting_after?: string; ending_before?: string } {
  return {
    ...(opts.startingAfter ? { starting_after: opts.startingAfter } : {}),
    ...(opts.endingBefore ? { ending_before: opts.endingBefore } : {}),
  };
}
