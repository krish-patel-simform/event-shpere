import { Card } from "@/src/core/ui";
import { formatRupees } from "../utils/platform-fee-money";

const TICKET = 150_000;
const FEE = 5_000;

/**
 * The plain-words side card. It says the fee is charged on event tickets only: a paid session
 * seat is the organizer's price alone (decision in docs/payments-schema.md).
 */
export function FeeHowItWorks() {
  return (
    <Card title="How the fee works">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Example · {formatRupees(TICKET)} ticket, {formatRupees(FEE)} fee
          </p>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt>Ticket price</dt>
              <dd>{formatRupees(TICKET)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Platform fee</dt>
              <dd>{formatRupees(FEE)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line pt-2 font-semibold">
              <dt>Attendee pays</dt>
              <dd>{formatRupees(TICKET + FEE)}</dd>
            </div>
          </dl>
        </div>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
          <li>
            The ticket price goes to the organizer&apos;s Stripe account. The
            fee stays with EventSphere.
          </li>
          <li>
            The fee is charged once on an event ticket. A paid session seat has
            no fee: the organizer&apos;s price is all the attendee pays.
          </li>
          <li>
            It is copied onto each payment when it is created. A change never
            touches earlier payments.
          </li>
          <li>A fee of ₹0 is allowed. It switches the fee off.</li>
        </ul>
      </div>
    </Card>
  );
}
