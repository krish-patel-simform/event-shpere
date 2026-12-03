import Link from "next/link";
import type { ReactNode } from "react";
import { zonedParts } from "@/src/core/format/format-zoned";
import { Alert, Badge, Logo, Timeline } from "@/src/core/ui";
import {
  CardBrandMark,
  cardBrandName,
  formatMoney,
} from "@/src/features/payments";
import { receiptPath } from "../routes";
import type {
  PaymentReceiptDto,
  PaymentReceiptRefundDto,
  ReceiptCardDto,
  ReceiptDto,
  RefundReceiptDto,
} from "../schemas/receipt.schemas";
import {
  HISTORY_TIME_ZONE,
  ITEM_LABEL,
  refundReasonLabel,
} from "../utils/payment-history-view";
import { splitRefund } from "../utils/refund-split";

/** "10 Nov 2026" */
function day(iso: string): string {
  const p = zonedParts(iso, HISTORY_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "10 Nov 2026, 18:22 IST" */
function dayAndTime(iso: string): string {
  const p = zonedParts(iso, HISTORY_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} IST`;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** The receipt number is the payment's or the refund's id: long, so it may break across lines. */
function NumberChip({ value }: { value: string }) {
  return (
    <code className="inline-block break-all rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-xs font-semibold">
      {value}
    </code>
  );
}

/** The card as Saved cards shows it: the brand logo and the masked number, the brand in words for screen readers. */
function CardLine({ card }: { card: ReceiptCardDto }) {
  return (
    <span className="flex items-center gap-3">
      <CardBrandMark brand={card.brand} />
      <span className="sr-only">
        {cardBrandName(card.brand)} card ending in {card.last4}
      </span>
      <span aria-hidden="true" className="tabular-nums tracking-wide">
        •••• •••• •••• {card.last4}
      </span>
    </span>
  );
}

function Header({
  kind,
  badge,
  receiptNumber,
  when,
}: {
  kind: string;
  badge: ReactNode;
  receiptNumber: string;
  when: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
      <div>
        <Logo />
        <p className="mt-1 text-sm text-muted">{kind}</p>
      </div>
      <div className="min-w-0 max-w-full space-y-1 text-right">
        {badge}
        <div>
          <NumberChip value={receiptNumber} />
        </div>
        <p className="text-sm text-muted">{when}</p>
      </div>
    </div>
  );
}

const PAYMENT_BADGE: Record<
  PaymentReceiptDto["status"],
  { label: string; tone: "success" | "brand" | "neutral" }
> = {
  paid: { label: "Paid", tone: "success" },
  partially_refunded: { label: "Partially refunded", tone: "brand" },
  refunded: { label: "Refunded", tone: "neutral" },
};

function itemNote(receipt: {
  itemKind: PaymentReceiptDto["itemKind"];
  eventTitle: string | null;
}): string {
  return receipt.itemKind === "session_seat" && receipt.eventTitle
    ? `${ITEM_LABEL.session_seat} · ${receipt.eventTitle}`
    : ITEM_LABEL[receipt.itemKind];
}

/** The sum of some refunds' amounts. */
const sumOf = (refunds: readonly PaymentReceiptRefundDto[]): number =>
  refunds.reduce((sum, refund) => sum + refund.amount, 0);

/**
 * The payment, and under it the refunds of that payment, so the buyer sees what was paid, what went
 * back or is on its way, and what is left. The item row says how much of the price was refunded;
 * the fee row says whether the fee went back (only a full refund returns it).
 */
function PaymentTable({ receipt }: { receipt: PaymentReceiptDto }) {
  const settled = receipt.refunds.filter(
    (refund) => refund.status === "succeeded",
  );
  const pending = receipt.refunds.filter(
    (refund) => refund.status === "pending",
  );
  const priceBack = (refunds: readonly PaymentReceiptRefundDto[]) =>
    refunds.reduce(
      (sum, refund) =>
        sum +
        splitRefund(refund.amount, receipt.priceAmount, receipt.feeAmount)
          .priceRefunded,
      0,
    );
  const settledPrice = priceBack(settled);
  const pendingPrice = priceBack(pending);
  const net = receipt.totalAmount - sumOf(receipt.refunds);
  const feeReturned = settled.some((refund) => refund.includesFee);

  const feeNote = feeReturned
    ? "Returned with a full refund"
    : receipt.refunds.length > 0
      ? "Kept by EventSphere. A partial refund does not return it."
      : "Kept by EventSphere";
  const netNote =
    pending.length > 0
      ? "Your bank has not confirmed the refund yet"
      : net === 0
        ? "Nothing is left to pay for this order"
        : "Total paid minus refunds";

  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Item
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line">
            <td className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {receipt.title}
                {settledPrice > 0 && (
                  <Badge tone="brand">
                    {formatMoney(settledPrice)} refunded
                  </Badge>
                )}
                {pendingPrice > 0 && (
                  <Badge tone="warning">
                    {formatMoney(pendingPrice)} refund in progress
                  </Badge>
                )}
              </div>
              <div className="text-muted">
                {itemNote(receipt)} · goes to the organiser
              </div>
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatMoney(receipt.priceAmount)}
            </td>
          </tr>
          <tr className="border-t border-line">
            <td className="px-4 py-3">
              <div className="font-semibold">Platform fee</div>
              <div className="text-muted">{feeNote}</div>
            </td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatMoney(receipt.feeAmount)}
            </td>
          </tr>
          <tr className="border-t border-line bg-surface-subtle">
            <td className="px-4 py-3">
              <div className="text-base font-semibold">Total paid</div>
              <div className="text-muted">Charged in USD</div>
            </td>
            <td className="px-4 py-3 text-right text-lg font-semibold tabular-nums">
              {formatMoney(receipt.totalAmount)}
            </td>
          </tr>

          {receipt.refunds.length > 0 && (
            <>
              <tr className="border-t border-line bg-surface-subtle">
                <th
                  scope="colgroup"
                  colSpan={2}
                  className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  Refunds
                </th>
              </tr>
              {receipt.refunds.map((refund) => {
                const full = refund.amount >= receipt.totalAmount;
                const done = refund.status === "succeeded";
                return (
                  <tr key={refund.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        {full ? "Full refund" : "Partial refund"}
                        <Badge tone={done ? "success" : "warning"}>
                          {done ? "Succeeded" : "Processing"}
                        </Badge>
                      </div>
                      <div className="wrap-break-word text-muted">
                        {day(refund.at)}
                        {receipt.card &&
                          ` · to ${cardBrandName(receipt.card.brand)} ending ${receipt.card.last4}`}
                        {` · refund number ${refund.id}`}
                        {refund.includesFee &&
                          ` · includes the ${formatMoney(receipt.feeAmount)} platform fee`}
                      </div>
                      {done && (
                        <Link
                          href={receiptPath(refund.id)}
                          className="text-sm font-semibold text-brand hover:underline"
                        >
                          View refund receipt
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      −{formatMoney(refund.amount)}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-line bg-surface-subtle">
                <td className="px-4 py-3">
                  <div className="text-base font-semibold">
                    {pending.length > 0
                      ? "Net paid once the refund completes"
                      : "Net paid"}
                  </div>
                  <div className="text-muted">{netNote}</div>
                </td>
                <td className="px-4 py-3 text-right text-lg font-semibold tabular-nums">
                  {formatMoney(net)}
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** The note under the table that says where the refunds leave the receipt. */
function RefundNote({ receipt }: { receipt: PaymentReceiptDto }) {
  const pending = receipt.refunds.some((refund) => refund.status === "pending");
  const net = receipt.totalAmount - sumOf(receipt.refunds);

  if (pending) {
    return (
      <Alert tone="warning" title="Your refund is on its way">
        It can take 5 to 10 business days to show on your statement. Press
        Refresh to check again.
      </Alert>
    );
  }
  if (receipt.refunds.length === 0) return null;
  if (net === 0) {
    return (
      <Alert tone="info" title="This payment was refunded in full">
        The {receipt.itemKind === "session_seat" ? "seat" : "ticket"} was
        cancelled, so this receipt is kept only as a record. The refund has its
        own receipt.
      </Alert>
    );
  }
  return (
    <Alert tone="info" title="Part of this payment was refunded">
      This receipt is still valid for the {formatMoney(net)} that was not
      refunded. The refund has its own receipt.
    </Alert>
  );
}

function PaymentReceiptBody({ receipt }: { receipt: PaymentReceiptDto }) {
  const refundOnItsWay =
    receipt.status === "paid" &&
    receipt.refunds.some((refund) => refund.status === "pending");
  const badge = refundOnItsWay
    ? { label: "Refund in progress", tone: "warning" as const }
    : PAYMENT_BADGE[receipt.status];

  return (
    <>
      <Header
        kind="Payment receipt"
        badge={<Badge tone={badge.tone}>{badge.label}</Badge>}
        receiptNumber={receipt.id}
        when={`Paid on ${dayAndTime(receipt.paidAt)}`}
      />

      <dl className="grid gap-5 sm:grid-cols-2">
        <Fact label="Billed to">
          {receipt.billedToName}
          <br />
          <span className="text-muted">{receipt.billedToEmail}</span>
        </Fact>
        {receipt.card && (
          <Fact label="Paid with">
            <CardLine card={receipt.card} />
          </Fact>
        )}
        <Fact label="Organiser">{receipt.organizerName}</Fact>
      </dl>

      <PaymentTable receipt={receipt} />

      <RefundNote receipt={receipt} />

      <p className="text-sm text-muted">
        Keep this receipt for your records. Questions about a payment: contact
        support and quote receipt number {receipt.id}.
      </p>
    </>
  );
}

/**
 * The refund set against the payment it belongs to, so it cannot be mistaken for a payment: what
 * was paid, what went back, line by line, and what was not refunded (the platform fee a buyer's own
 * cancel does not return).
 */
function RefundTable({ receipt }: { receipt: RefundReceiptDto }) {
  const feeBack = receipt.feeReturnedAmount > 0;
  const notRefunded = receipt.originalTotalAmount - receipt.totalRefundedAmount;

  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-sm">
        <caption className="sr-only">
          What was paid and what was refunded
        </caption>
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Item
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              Paid
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              Refunded
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line">
            <td className="px-4 py-3">
              <div className="font-semibold">{receipt.title}</div>
              <div className="text-muted">{itemNote(receipt)}</div>
            </td>
            <td className="px-4 py-3 text-right tabular-nums text-muted">
              {formatMoney(receipt.originalPriceAmount)}
            </td>
            <td className="px-4 py-3 text-right tabular-nums font-semibold text-success">
              {formatMoney(receipt.priceRefundedAmount)}
            </td>
          </tr>
          <tr className="border-t border-line">
            <td className="px-4 py-3">
              <div className="font-semibold">Platform fee</div>
              <div className="text-muted">
                {feeBack ? "Returned with a full refund" : "Not refunded"}
              </div>
            </td>
            <td className="px-4 py-3 text-right tabular-nums text-muted">
              {formatMoney(receipt.originalFeeAmount)}
            </td>
            <td
              className={`px-4 py-3 text-right tabular-nums font-semibold ${feeBack ? "text-success" : "text-muted"}`}
            >
              {formatMoney(receipt.feeReturnedAmount)}
            </td>
          </tr>
          <tr className="border-t border-line bg-surface-subtle">
            <td className="px-4 py-3 text-base font-semibold">Total</td>
            <td className="px-4 py-3 text-right tabular-nums">
              {formatMoney(receipt.originalTotalAmount)}
            </td>
            <td className="px-4 py-3 text-right text-lg font-semibold tabular-nums text-success">
              {formatMoney(receipt.totalRefundedAmount)}
            </td>
          </tr>
          {notRefunded > 0 && (
            <tr className="border-t border-line">
              <td className="px-4 py-3 text-muted" colSpan={2}>
                Not refunded
              </td>
              <td className="px-4 py-3 text-right tabular-nums text-muted">
                {formatMoney(notRefunded)}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function RefundReceiptBody({ receipt }: { receipt: RefundReceiptDto }) {
  const reason = refundReasonLabel(receipt.reason, receipt.itemKind);

  return (
    <>
      <Header
        kind="Refund receipt"
        badge={<Badge tone="success">Refund succeeded</Badge>}
        receiptNumber={receipt.id}
        when={`Refunded on ${dayAndTime(receipt.refundedAt)}`}
      />

      <dl className="grid gap-5 sm:grid-cols-2">
        {receipt.card && (
          <Fact label="Refunded to">
            <CardLine card={receipt.card} />
          </Fact>
        )}
        <Fact label="Reason">{reason}</Fact>
        <Fact label="Original payment">
          <NumberChip value={receipt.originalPaymentId} />
          <br />
          <span className="text-muted">
            {formatMoney(receipt.originalTotalAmount)} paid on{" "}
            {day(receipt.originalPaidAt)}
          </span>
        </Fact>
      </dl>

      <RefundTable receipt={receipt} />

      <section aria-labelledby="receipt-steps">
        <h2 id="receipt-steps" className="mb-3 font-semibold">
          What happened
        </h2>
        <Timeline
          items={[
            {
              title: "Payment received",
              detail: `${dayAndTime(receipt.originalPaidAt)} · ${formatMoney(receipt.originalTotalAmount)}`,
              done: true,
            },
            {
              title: "Refund requested",
              detail: `${dayAndTime(receipt.requestedAt)} · ${reason}`,
              done: true,
            },
            {
              title: "Refund issued to your card",
              detail: `${dayAndTime(receipt.refundedAt)} · ${formatMoney(receipt.totalRefundedAmount)}`,
              done: true,
            },
          ]}
          strongTitles
        />
        <p className="mt-3 text-sm text-muted">
          Your bank may take 5 to 10 business days to show the refund on your
          statement.
        </p>
      </section>

      <p className="text-sm text-muted">
        Keep this refund receipt for your records. Questions: contact support
        and quote refund number {receipt.id}.
      </p>
    </>
  );
}

/**
 * The printable receipt itself: a payment's (with a note when part of it was refunded) or a
 * refund's (with what happened). The receipt number is our own payment or refund id; no Stripe id
 * is shown. The card line appears only when Stripe could be asked for it.
 */
export function ReceiptDocument({ receipt }: { receipt: ReceiptDto }) {
  return (
    <article className="space-y-6 rounded-lg border border-line bg-surface p-6 shadow-sm sm:p-8">
      {receipt.kind === "payment" ? (
        <PaymentReceiptBody receipt={receipt} />
      ) : (
        <RefundReceiptBody receipt={receipt} />
      )}
    </article>
  );
}
