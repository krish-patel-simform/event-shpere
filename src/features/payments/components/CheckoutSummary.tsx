import { Card } from "@/src/core/ui";
import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";
import { formatRupees } from "../utils/platform-fee-money";

type Props = {
  payment: Pick<
    PaymentStatusDto,
    | "itemAmount"
    | "platformFeeAmount"
    | "totalAmount"
    | "currency"
    | "event"
    | "session"
  >;
  /** Who is paying, when known: shown at the bottom so the buyer sees the right account. */
  payer?: { name: string; email: string };
};

/**
 * "Order summary": what the buyer pays and where each part goes. The ticket price goes to the
 * organizer, the platform fee stays with EventSphere, and the total is what the card is charged.
 * A payment without a fee has no fee line. All amounts come from our own payment row (paise).
 */
export function CheckoutSummary({ payment, payer }: Props) {
  const { itemAmount, platformFeeAmount, totalAmount, currency } = payment;
  const total = formatRupees(totalAmount);

  return (
    <Card title="Order summary">
      <div className="space-y-4">
        <div>
          <p className="font-semibold">
            {payment.session?.title ?? payment.event.title}
          </p>
          {payment.session && (
            <p className="text-sm text-muted">{payment.event.title}</p>
          )}
        </div>

        <dl className="space-y-3 text-sm">
          <Line
            label={payment.session ? "Session seat" : "Event ticket"}
            note="Goes to the organiser"
            value={formatRupees(itemAmount)}
          />
          {platformFeeAmount > 0 && (
            <Line
              label="Platform fee"
              note="Kept by EventSphere"
              value={formatRupees(platformFeeAmount)}
            />
          )}
          <div className="border-t border-line pt-3">
            <Line
              label="Total"
              note={`Charged in ${currency.toUpperCase()}`}
              value={total}
              strong
            />
          </div>
        </dl>

        <ul className="space-y-1.5 text-sm text-muted">
          <li>
            {payment.session
              ? "Your seat is booked as soon as the payment is confirmed."
              : "Your ticket code is issued as soon as the payment is confirmed."}
          </li>
          <li>
            If the organiser cancels the {payment.session ? "session" : "event"}
            , you get all {total} back.
          </li>
        </ul>

        {payer && (
          <div className="border-t border-line pt-3 text-sm">
            <p className="text-muted">Paying as</p>
            <p className="font-semibold">{payer.name}</p>
            <p className="break-all text-muted">{payer.email}</p>
          </div>
        )}
      </div>
    </Card>
  );
}

function Line({
  label,
  note,
  value,
  strong = false,
}: {
  label: string;
  note: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt>
        <span className={strong ? "block font-semibold" : "block"}>
          {label}
        </span>
        <span className="block text-xs text-muted">{note}</span>
      </dt>
      <dd
        className={
          strong
            ? "text-lg font-semibold tabular-nums"
            : "font-semibold tabular-nums"
        }
      >
        {value}
      </dd>
    </div>
  );
}
