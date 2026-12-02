import Link from "next/link";
import type { ReactNode } from "react";
import { Alert, Button, buttonStyles } from "@/src/core/ui";
import { formatMoney, PAYMENT_ROUTES } from "@/src/features/payments";
import { payoutPath } from "../routes";
import type { EarningsOverview } from "../types/earnings";
import { formatShortDay, formatTime } from "../utils/earnings-view";

/** Numbers older than this are said to be a few minutes behind. */
const STALE_AFTER_MS = 15 * 60 * 1000;

const LINK = buttonStyles({ variant: "secondary" });

/** "Weekly on Fridays to HDFC Bank ••4821." with whatever of the two Stripe has told us. */
function payoutsOnLine(account: EarningsOverview["account"]): string {
  const { scheduleLabel, bankLabel } = account;
  if (scheduleLabel && bankLabel) return `${scheduleLabel} to ${bankLabel}.`;
  if (scheduleLabel) return `${scheduleLabel}.`;
  if (bankLabel) return `Payouts go to ${bankLabel}.`;
  return "";
}

/**
 * The notices at the top of the overview, chosen from the data: the account's state, a failed
 * payout, a balance below zero, a held first payout, and numbers that are a few minutes old. The
 * calm "Payouts are on" line shows only when nothing else needs saying.
 */
export function EarningsAlerts({
  overview,
  now,
  onRefresh,
}: {
  overview: EarningsOverview;
  now: Date;
  onRefresh: () => void;
}) {
  const { account, balance, failedPayout } = overview;
  const stale =
    now.getTime() - new Date(balance.asOf).getTime() > STALE_AFTER_MS;
  const owing = balance.owedToPlatformCents > 0;
  const accountLink = (label: string) => (
    <Link href={PAYMENT_ROUTES.organizerPayout} className={LINK}>
      {label}
    </Link>
  );

  const notices: ReactNode[] = [];

  if (account.state === "not_connected") {
    notices.push(
      <Alert
        key="not-connected"
        tone="warning"
        title="Connect a payout account to get paid"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Until it is connected, your events cannot take paid registrations.
            Nothing is lost: it takes about 5 minutes on Stripe.
          </p>
          {accountLink("Connect payout account")}
        </div>
      </Alert>,
    );
  }
  if (account.state === "restricted") {
    notices.push(
      <Alert key="restricted" tone="warning" title="Payouts are paused">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Stripe needs more information about you or your bank account.
            Payments keep coming in and stay in your balance. Nothing is lost.
          </p>
          {accountLink("Finish on Stripe")}
        </div>
      </Alert>,
    );
  }
  if (account.state === "disconnected" && account.disconnectedOn) {
    notices.push(
      <Alert key="disconnected" tone="info" title="Payout account disconnected">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            You disconnected it on {formatShortDay(account.disconnectedOn)}.
            Your earnings history stays here. Paid registrations are off until
            you connect an account again.
          </p>
          {accountLink("Connect payout account")}
        </div>
      </Alert>,
    );
  }
  if (failedPayout) {
    notices.push(
      <Alert
        key="failed"
        tone="error"
        title={`Your payout of ${formatMoney(failedPayout.amountCents)} on ${formatShortDay(failedPayout.sentAt)} failed`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Your bank could not accept it. The money is back in your balance.
            Check that your bank details are right so the next payout can go
            through.
            {failedPayout.failureMessage && (
              <span className="mt-1 block">
                Reason: {failedPayout.failureMessage}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {accountLink("Update bank details")}
            <Link href={payoutPath(failedPayout.id)} className={LINK}>
              View payout
            </Link>
          </div>
        </div>
      </Alert>,
    );
  }
  if (owing) {
    notices.push(
      <Alert
        key="owing"
        tone="warning"
        title="Refunds are more than your available balance"
      >
        We take the difference from your next sales, so the next payout may be
        smaller or skipped. Nothing is charged to your bank account.
      </Alert>,
    );
  }
  if (account.firstPayoutFrom) {
    notices.push(
      <Alert key="first" tone="info" title="Your first payout can take longer">
        Stripe holds the first payout of a new account, usually up to 7 days.
        After that payouts leave every Friday.
      </Alert>,
    );
  }
  if (stale) {
    notices.push(
      <Alert
        key="stale"
        tone="info"
        title={`Showing numbers from ${formatTime(balance.asOf)}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Stripe is slow to answer, so these may be a few minutes behind. Your
            money is not affected.
          </p>
          <Button variant="secondary" onClick={onRefresh}>
            Refresh
          </Button>
        </div>
      </Alert>,
    );
  }
  if (notices.length === 0 && account.state === "active") {
    notices.push(
      <Alert key="on" tone="info" title="Payouts are on">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{payoutsOnLine(account)} Stripe sets the exact timing.</p>
          {accountLink("Payout account")}
        </div>
      </Alert>,
    );
  }

  return <div className="space-y-3">{notices}</div>;
}
