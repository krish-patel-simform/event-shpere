import Link from "next/link";
import { zonedParts } from "@/src/core/format/format-zoned";
import { Badge, cn } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { receiptPath } from "../routes";
import type { PaymentHistoryLineDto } from "../schemas/payment-history.schemas";
import {
  HISTORY_TIME_ZONE,
  ITEM_LABEL,
  receiptAvailability,
  refundReasonLabel,
  STATUS_LABEL,
  STATUS_TONE,
} from "../utils/payment-history-view";

const TH = "px-4 py-2.5 font-semibold";

/** "3 Nov" */
function shortDay(iso: string): string {
  const p = zonedParts(iso, HISTORY_TIME_ZONE);
  return `${p.day} ${p.month}`;
}

/** "Session seat · Cloud Native Day Bengaluru" or just "Event ticket". */
function whatLine(line: PaymentHistoryLineDto): string {
  return line.itemKind === "session_seat" && line.eventTitle
    ? `${ITEM_LABEL.session_seat} · ${line.eventTitle}`
    : ITEM_LABEL[line.itemKind];
}

/** The line under the title: what it is for, and for a refund why the money went back. */
function descriptionLine(line: PaymentHistoryLineDto): string {
  if (line.kind === "refund" && line.refundReason) {
    return `${refundReasonLabel(line.refundReason, line.itemKind)} · ${whatLine(line)}`;
  }
  return whatLine(line);
}

/** The small line under the status badge, built from what the server sent. */
function statusNote(line: PaymentHistoryLineDto): string | null {
  switch (line.status) {
    case "failed":
      return line.failureReason ?? "Payment failed";
    case "partially_refunded":
    case "refunded":
      return line.refundedAmount && line.refundedAt
        ? `${formatMoney(line.refundedAmount)} refunded on ${shortDay(line.refundedAt)}`
        : null;
    case "refund_in_progress":
      return line.pendingRefundAmount
        ? `Refund of ${formatMoney(line.pendingRefundAmount)} on its way`
        : null;
    default:
      return null;
  }
}

/**
 * View receipt opens the receipt page (print is there). A failed attempt has no receipt at all,
 * and a refund on its way gets one when it lands.
 */
function ReceiptAction({ line }: { line: PaymentHistoryLineDto }) {
  const availability = receiptAvailability(line);
  if (availability === "none") {
    return (
      <p className="text-sm text-muted">
        {line.status === "failed" ? "No receipt · not charged" : "No receipt"}
      </p>
    );
  }
  if (availability === "after_refund") {
    return <p className="text-sm text-muted">Receipt after refund</p>;
  }
  return (
    <Link
      href={receiptPath(line.id)}
      className="text-sm font-semibold text-brand hover:underline"
    >
      View receipt
    </Link>
  );
}

function AmountCell({ line }: { line: PaymentHistoryLineDto }) {
  if (line.kind === "refund") {
    const failed = line.status === "refund_failed";
    return (
      <>
        <div className={cn("font-semibold", !failed && "text-success")}>
          +{formatMoney(line.amount)}
        </div>
        <div className="text-muted">
          {failed ? "Contact support" : "Back to you"}
        </div>
      </>
    );
  }
  if (line.status === "failed") {
    return (
      <>
        <div className="font-semibold">{formatMoney(line.amount)}</div>
        <div className="text-muted">Not charged</div>
      </>
    );
  }
  // A payment that was refunded (in part or in full) shows what was refunded as its value, with
  // what was paid underneath. Without a refund it shows the amount paid.
  if (line.refundedAmount && line.refundedAt) {
    return (
      <>
        <div className="font-semibold">{formatMoney(line.refundedAmount)}</div>
        <div className="text-muted">of {formatMoney(line.amount)} paid</div>
      </>
    );
  }
  return (
    <>
      <div className="font-semibold">{formatMoney(line.amount)}</div>
      {line.priceAmount !== null && line.feeAmount !== null && (
        <div className="text-muted">
          {formatMoney(line.priceAmount)} + {formatMoney(line.feeAmount)} fee
        </div>
      )}
    </>
  );
}

/**
 * The ledger of one page: each payment and each refund is its own line. Shows what the buyer needs
 * (date, what for, amount with its fee, status, the receipt number) and never a Stripe id: the
 * number is our own payment or refund id.
 */
export function PaymentHistoryTable({
  rows,
}: {
  rows: readonly PaymentHistoryLineDto[];
}) {
  return (
    // Wide table: it scrolls inside the card on phones, not the whole page.
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className={TH}>
              Date
            </th>
            <th scope="col" className={TH}>
              Description
            </th>
            <th scope="col" className={cn(TH, "text-right")}>
              Amount
            </th>
            <th scope="col" className={TH}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((line) => {
            const when = zonedParts(line.occurredAt, HISTORY_TIME_ZONE);
            const note = statusNote(line);
            return (
              <tr key={line.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap px-4 py-3">
                  <div className="font-semibold">
                    {when.day} {when.month} {when.year}
                  </div>
                  <div className="text-muted">
                    {when.hour}:{when.minute}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold">
                    {line.kind === "refund"
                      ? `Refund · ${line.title}`
                      : line.title}
                  </div>
                  <div className="text-muted">{descriptionLine(line)}</div>
                  {receiptAvailability(line) !== "none" && (
                    // The id is a payment's or a refund's own id (the receipt number): say which.
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span>
                        {line.kind === "refund" ? "Refund ID" : "Payment ID"}
                      </span>
                      <code className="break-all rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-foreground">
                        {line.id}
                      </code>
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                  <AmountCell line={line} />
                </td>
                <td className="px-4 py-3">
                  <Badge tone={STATUS_TONE[line.status]}>
                    {STATUS_LABEL[line.status]}
                  </Badge>
                  {note && <div className="mt-1 text-muted">{note}</div>}
                  <div className="mt-2">
                    <ReceiptAction line={line} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
