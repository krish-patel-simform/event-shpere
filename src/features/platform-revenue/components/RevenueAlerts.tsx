import Link from "next/link";
import type { ReactNode } from "react";
import { formatTime, formatWeekdayDay } from "@/src/core/format/format-india";
import { Alert, Button, buttonStyles } from "@/src/core/ui";
import { REVENUE_ROUTES } from "../routes";
import type { RevenueOverview } from "../types/revenue";
import { formatExact as exact } from "../utils/revenue-view";

/** Numbers older than this are said to be a few minutes behind. */
const STALE_AFTER_MS = 15 * 60 * 1000;

/**
 * The notices on the overview, chosen from the data: a fee of zero, a net below zero, Stripe not
 * answering, our records differing from Stripe's, a balance below zero, numbers a few minutes old
 * and a failed payout. Nothing is hidden: a negative number is shown as it is, with the reason.
 */
export function RevenueAlerts({
  overview,
  now,
  onRefresh,
}: {
  overview: RevenueOverview;
  now: Date;
  onRefresh: () => void;
}) {
  const { stripe, reconciliation, breakdown, failedPayout } = overview;
  const notices: ReactNode[] = [];

  if (overview.fee.currentCents === 0) {
    notices.push(
      <Alert
        key="zero-fee"
        tone="warning"
        title="The fee is $0, so every payment costs money"
      >
        Attendees pay no platform fee but Stripe still charges its processing
        cost. Each payment lowers net revenue.
      </Alert>,
    );
  } else if (breakdown.netCents < 0) {
    notices.push(
      <Alert
        key="net-negative"
        tone="info"
        title="Refunds returned more fees than were collected"
      >
        The number is shown as is, never hidden. A short period with many
        refunds can go below zero.
      </Alert>,
    );
  }

  if (!stripe.available) {
    notices.push(
      <Alert key="stripe-down" tone="warning" title="Stripe is not answering">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Fees and the chart come from our records and are correct. The
            platform balance and payout numbers are hidden until Stripe
            responds.
          </p>
          <Button variant="secondary" onClick={onRefresh}>
            Try again
          </Button>
        </div>
      </Alert>,
    );
  }

  if (reconciliation.status === "mismatch") {
    const gap = reconciliation.feesOursCents - reconciliation.feesStripeCents;
    notices.push(
      <Alert key="mismatch" tone="error" title="Our records differ from Stripe">
        <p>
          For {overview.rangeLabel}, we count {reconciliation.paymentsOurs}{" "}
          payments and Stripe counts {reconciliation.paymentsStripe}. The gap is{" "}
          {exact(gap)} in fees. Net revenue above is based on our records until
          this is resolved.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled
            title="Needs the reconciliation API (not built yet)"
          >
            Show the missing payment
          </Button>
          <Button
            variant="secondary"
            disabled
            title="Needs the Stripe dashboard link (not built yet)"
          >
            Open in Stripe
          </Button>
        </div>
      </Alert>,
    );
  }

  if (stripe.balance && stripe.balance.availableCents < 0) {
    notices.push(
      <Alert
        key="negative"
        tone="warning"
        title="The Stripe balance is below zero"
      >
        Refunds and Stripe costs are higher than the fees available. The gap is
        taken from the next payments. Nothing is charged to anyone.
      </Alert>,
    );
  }

  if (failedPayout) {
    notices.push(
      <Alert
        key="failed"
        tone="error"
        title="A payout to the platform bank failed"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            The {exact(failedPayout.amountCents)} sent on{" "}
            {formatWeekdayDay(failedPayout.sentAt)} did not arrive. The money is
            back in the Stripe balance and its lines show Available again. Check
            the bank account in Stripe.
          </p>
          <Link
            href={REVENUE_ROUTES.payouts}
            className={buttonStyles({ variant: "secondary" })}
          >
            View payouts
          </Link>
        </div>
      </Alert>,
    );
  }

  if (
    stripe.available &&
    now.getTime() - new Date(stripe.asOf).getTime() > STALE_AFTER_MS
  ) {
    notices.push(
      <Alert
        key="stale"
        tone="info"
        title={`Showing numbers from ${formatTime(stripe.asOf)}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            Stripe is slow to answer, so the balance may be a few minutes
            behind. Fees from our records are up to date.
          </p>
          <Button variant="secondary" onClick={onRefresh}>
            Refresh
          </Button>
        </div>
      </Alert>,
    );
  }

  return notices.length > 0 ? <div className="space-y-3">{notices}</div> : null;
}
