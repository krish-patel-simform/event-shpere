"use client";

import { Card } from "@/src/core/ui";
import { useGetCurrentPlatformFee } from "../hooks/useGetCurrentPlatformFee";
import { formatRupees } from "../utils/platform-fee-money";

/** An illustration, not data: ₹1,500 in paise. The fee beside it is the real one. */
const EXAMPLE_TICKET_PRICE = 150_000;

/** The fee's cell: a skeleton while loading, then the amount, "Not set yet" or an error note. */
function FeeValue() {
  const fee = useGetCurrentPlatformFee();

  if (fee.isPending) {
    return (
      <span
        role="status"
        aria-busy="true"
        className="inline-block h-4 w-12 animate-pulse rounded bg-surface-subtle align-middle"
      >
        <span className="sr-only">Loading the platform fee</span>
      </span>
    );
  }
  if (fee.isError) return <span className="text-muted">Could not load</span>;
  if (fee.data === null) return <span className="text-muted">Not set yet</span>;
  return <>{formatRupees(fee.data.feeAmount)}</>;
}

/**
 * Explains the money flow with one example ticket: the organizer receives the full ticket price,
 * and the attendee pays the platform fee on top. The fee is read from the API, so a change the
 * admin made shows here; only the example ticket price is made up.
 */
export function HowYouGetPaidCard() {
  return (
    <Card
      title="How you get paid"
      description="Example for a ticket of ₹1,500. The platform fee is the one in force today."
    >
      <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-2">
        <dt className="text-muted">Ticket price you set</dt>
        <dd className="text-right">{formatRupees(EXAMPLE_TICKET_PRICE)}</dd>
        <dt className="text-muted">You receive in your account</dt>
        <dd className="text-right font-semibold">
          {formatRupees(EXAMPLE_TICKET_PRICE)}
        </dd>
        <dt className="text-muted">
          Platform fee, paid by the attendee on top
        </dt>
        <dd className="text-right">
          <FeeValue />
        </dd>
      </dl>
      <p className="mt-4 max-w-2xl text-sm text-muted">
        Money goes from the attendee to your Stripe account. EventSphere never
        holds it. Stripe pays out to your bank on its own schedule. If you
        cancel an event, attendees are refunded in full and the transfer is
        reversed. The platform fee can change; the amount shown at checkout is
        the one that applies to that ticket.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        Test mode: payments here use Stripe&apos;s test environment, and payout
        accounts are set up for the United States. When Stripe asks for your
        details, use its test data (a US address and a test bank account).
        Accounts in other countries, including India, cannot be connected.
      </p>
    </Card>
  );
}
