import Link from "next/link";
import type { ReactNode } from "react";
import {
  buttonStyles,
  Card,
  Kpi,
  SourceBadge,
  type DataSource,
} from "@/src/core/ui";
import { formatMoney, PAYMENT_ROUTES } from "@/src/features/payments";
import type { EarningsOverview } from "../types/earnings";
import { formatShortDay, formatWeekdayDay } from "../utils/earnings-view";

/** The line under "Available to pay out": what happens to that money, by the account's state. */
function availableNote(overview: EarningsOverview): string {
  const { account, balance } = overview;
  if (account.state === "not_connected") return "Nothing earned yet";
  if (account.state === "restricted")
    return "Held until Stripe has what it needs";
  if (account.state === "disconnected")
    return "Will go out once an account is connected";
  if (balance.owedToPlatformCents > 0) {
    return `Owed to the platform: ${formatMoney(balance.owedToPlatformCents)}`;
  }
  if (account.firstPayoutFrom)
    return `First payout from ${formatShortDay(account.firstPayoutFrom)}`;
  if (balance.nextPayoutAt) {
    return `Next payout ${formatWeekdayDay(balance.nextPayoutAt)}${account.bankLabel ? ` · to ${account.bankLabel}` : ""}`;
  }
  // No exact date (Stripe does not give one): say how often, and where, when known.
  return [
    account.scheduleLabel ? `${account.scheduleLabel} payouts` : null,
    account.bankLabel ? `to ${account.bankLabel}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The line under "Payout interval": why it is empty when Stripe gave no schedule. */
function intervalNote(account: EarningsOverview["account"]): string {
  if (account.scheduleLabel) {
    return account.state === "restricted"
      ? "Payouts are paused until Stripe has what it needs"
      : "How often Stripe sends your money to your bank";
  }
  return account.state === "active"
    ? "Stripe did not say"
    : "Shown once a payout account is connected";
}

/**
 * Where the organizer's money is: what can go out in the next payout, what is held for a few days
 * and what is already on its way to the bank. These are Stripe's own balance figures for the
 * organizer's connected account, so they do not depend on the period chosen above.
 */
export function BalanceSection({
  overview,
  source = "static",
  scheduleAction,
}: {
  overview: EarningsOverview;
  /** `live` once the figures come from Stripe, `static` while they are sample data. */
  source?: DataSource;
  /** The "Change interval" button, shown under the Payout interval tile when given. */
  scheduleAction?: ReactNode;
}) {
  const { account, balance } = overview;
  const action =
    account.state === "not_connected" || account.state === "disconnected"
      ? "Connect payout account"
      : account.state === "restricted"
        ? "Finish on Stripe"
        : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          Available to pay out
          <SourceBadge source={source} />
        </p>
        <p className="mt-1 text-4xl font-semibold tabular-nums">
          {formatMoney(balance.availableCents)}
        </p>
        <p className="mt-1 text-muted">{availableNote(overview)}</p>
        {balance.owedToPlatformCents > 0 && (
          <p className="mt-2 text-sm text-muted">
            A refund went out before enough sales had cleared. The next sales
            cover it.
          </p>
        )}
        {action && (
          <Link
            href={PAYMENT_ROUTES.organizerPayout}
            className={`${buttonStyles({ variant: "primary" })} mt-4`}
          >
            {action}
          </Link>
        )}
      </Card>

      <Card
        title="Where your money is"
        action={<SourceBadge source={source} />}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi
            label="Available"
            value={formatMoney(balance.availableCents)}
            note={
              account.state === "restricted"
                ? "Next payout: paused"
                : "In the next payout"
            }
          />
          <Kpi
            label="Pending"
            value={formatMoney(balance.pendingCents)}
            note="Held for a few days"
          />
          <Kpi
            label="In transit"
            value={formatMoney(balance.inTransitCents)}
            note="On its way to your bank"
          />
        </div>
        <div className="mt-3">
          <Kpi
            label="Payout interval"
            value={account.scheduleLabel ?? "—"}
            note={intervalNote(account)}
            action={scheduleAction}
          />
        </div>
      </Card>
    </div>
  );
}
