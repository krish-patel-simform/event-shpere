"use client";

import { FileDown, Landmark } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  Alert,
  Breadcrumb,
  Button,
  buttonStyles,
  Card,
  cn,
  DescriptionList,
  NumberedPagination,
  SourceBadge,
  Timeline,
  type DataSource,
  type TimelineItem,
} from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { EARNINGS_ROUTES } from "../routes";
import type { PayoutDetail, PayoutRow } from "../types/earnings";
import {
  formatDay,
  formatDayTime,
  formatLongDay,
  formatTime,
} from "../utils/earnings-view";
import { PayoutStatusBadge } from "./StatusBadges";

type Props = {
  state: "ready" | "loading" | "error" | "not_found";
  detail: PayoutDetail | null;
  /** The page of the lines inside the payout. */
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
  /** `live` once the payout comes from Stripe, `static` while it is sample data. */
  source?: DataSource;
};

const TH = "px-4 py-2.5 font-semibold";

function Message({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-line bg-surface px-5 py-12 text-center">
      <Landmark aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}

/** The payout's progress, step by step; a failed payout ends with the money back in the balance. */
function progressOf(
  payout: PayoutRow,
  createdAt: string,
  sentToBankAt: string | null,
): TimelineItem[] {
  const items: TimelineItem[] = [
    { title: "Payout created", detail: formatDayTime(createdAt), done: true },
  ];
  if (payout.status === "failed") {
    // Stripe does not give the moment the bank refused it, so no date is made up for this step.
    items.push(
      {
        title: "Bank could not accept it",
        done: true,
      },
      {
        title: "Money returned to your balance",
        detail: "Added to the next payout",
        done: true,
      },
    );
    return items;
  }
  if (payout.status === "pending") {
    items.push({ title: "Waiting to be sent to your bank", done: false });
    return items;
  }
  items.push({
    title: "Sent to your bank",
    detail: sentToBankAt ? formatDayTime(sentToBankAt) : undefined,
    done: true,
  });
  items.push(
    payout.status === "paid"
      ? {
          title: "Arrived",
          detail: payout.arrivesAt ? formatDay(payout.arrivesAt) : undefined,
          done: true,
        }
      : {
          title: "Expected to arrive",
          detail: payout.arrivesAt ? formatDay(payout.arrivesAt) : undefined,
          done: false,
        },
  );
  return items;
}

/**
 * One payout: how much, to which bank account, where it is on its way, and exactly which payments
 * and refunds it carried (so the organizer can match it with their bank statement). A failed payout
 * says why, and that the money came back to the balance.
 */
export function PayoutDetailView({
  state,
  detail,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onRetry,
  source = "static",
}: Props) {
  const back = (
    <Link
      href={EARNINGS_ROUTES.payouts}
      className={buttonStyles({ variant: "secondary" })}
    >
      Back to payouts
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Breadcrumb
        items={[
          { label: "Earnings", href: EARNINGS_ROUTES.overview },
          { label: "Payouts", href: EARNINGS_ROUTES.payouts },
          { label: detail ? `${detail.payout.id.slice(0, 10)}…` : "Payout" },
        ]}
      />

      {state === "loading" && (
        <div role="status" aria-label="Loading payout" className="space-y-4">
          <div className="h-24 animate-pulse rounded-lg bg-surface-subtle" />
          <div className="h-64 animate-pulse rounded-lg bg-surface-subtle" />
          <p className="sr-only">Loading payout…</p>
        </div>
      )}

      {state === "not_found" && (
        <Message
          title="We can't find this payout"
          text="It may not exist, or it belongs to another organizer account. Go back to your payouts and open it from there."
          action={back}
        />
      )}

      {state === "error" && (
        <Message
          title="We could not load this payout"
          text="Your money is not affected. Check your connection and try again."
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      )}

      {state === "ready" && detail && (
        <PayoutDetailBody
          detail={detail}
          page={page}
          pageSize={pageSize}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          source={source}
        />
      )}
    </div>
  );
}

function PayoutDetailBody({
  detail,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  source,
}: {
  detail: PayoutDetail;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  source: DataSource;
}) {
  const { payout } = detail;
  // null = the payments inside the payout cannot be read yet: say so, show no made-up lines.
  const linesKnown = detail.lines !== null;
  const lines = detail.lines ?? [];
  const payments = lines.filter((line) => line.kind === "payment");
  const refunds = lines.filter((line) => line.kind === "refund");
  const sum = (rows: typeof lines) =>
    rows.reduce((total, line) => total + line.amountCents, 0);
  const pageLines = lines.slice((page - 1) * pageSize, page * pageSize);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
            Payout of {formatMoney(payout.amountCents)}
            <PayoutStatusBadge status={payout.status} />
          </h1>
          <p className="text-muted">
            Sent {formatLongDay(payout.sentAt)} · {payout.bankLabel}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled
          title="Needs the export API (not built yet)"
        >
          <FileDown aria-hidden="true" className="size-4" />
          Export transactions
        </Button>
      </div>

      {payout.status === "failed" && (
        <Alert tone="error" title="Your bank could not accept this payout">
          The reason from the bank: “{payout.failureMessage ?? "not given"}”.
          The {formatMoney(payout.amountCents)} came back to your balance and
          goes out in your next payout.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Summary" action={<SourceBadge source={source} />}>
          <DescriptionList
            items={[
              { label: "Amount", value: formatMoney(payout.amountCents) },
              { label: "Bank account", value: payout.bankLabel },
              { label: "Sent", value: formatDay(payout.sentAt) },
              {
                label:
                  payout.status === "paid" ? "Arrived" : "Expected to arrive",
                value: payout.arrivesAt ? formatDay(payout.arrivesAt) : "—",
              },
              {
                label: "Payout ID",
                value: <code className="text-xs">{payout.id}</code>,
              },
              {
                label: "Transactions",
                value: linesKnown
                  ? `${payments.length} payments, ${refunds.length} refunds`
                  : "—",
              },
            ]}
          />
        </Card>
        <Card title="Progress" action={<SourceBadge source={source} />}>
          <Timeline
            items={progressOf(payout, detail.createdAt, detail.sentToBankAt)}
            strongTitles
          />
          {payout.status === "failed" && linesKnown && (
            <p className="mt-3 text-sm text-muted">
              The {lines.length} transactions inside it are listed below as
              before.
            </p>
          )}
        </Card>
      </div>

      {!linesKnown && (
        <Card
          title="Included in this payout"
          action={<SourceBadge source="static" />}
        >
          <p className="py-8 text-center text-muted">
            The payments and refunds inside this payout are not shown yet. The
            amount above is what Stripe sent to your bank.
          </p>
        </Card>
      )}

      {linesKnown && (
        <Card
          title="Included in this payout"
          description={`${lines.length} transactions that add up to ${formatMoney(sum(lines))}`}
          flush
        >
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
                  <th scope="col" className={TH}>
                    Type
                  </th>
                  <th scope="col" className={cn(TH, "text-right")}>
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageLines.map((line) => (
                  <tr key={line.id} className="border-t border-line align-top">
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="font-semibold">
                        {formatDay(line.occurredAt)}
                      </div>
                      <div className="text-muted">
                        {formatTime(line.occurredAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{line.who}</div>
                      <div className="text-muted">
                        {line.itemKind === "session_seat"
                          ? `Session seat · ${line.title} · ${line.eventTitle}`
                          : `Event ticket · ${line.eventTitle}`}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {line.kind === "refund" ? "Refund" : "Payment"}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                        line.amountCents > 0 ? "text-success" : "text-danger",
                      )}
                    >
                      {line.amountCents > 0 ? "+" : "−"}
                      {formatMoney(Math.abs(line.amountCents))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-1 border-t border-line bg-surface-subtle px-5 py-3 text-sm">
            <span>
              Payments{" "}
              <b className="tabular-nums">{formatMoney(sum(payments))}</b> (
              {payments.length})
            </span>
            <span>
              Refunds{" "}
              <b className="tabular-nums">
                {formatMoney(Math.abs(sum(refunds)))}
              </b>{" "}
              ({refunds.length})
            </span>
            <span>
              Payout total{" "}
              <b className="tabular-nums">{formatMoney(sum(lines))}</b>
            </span>
          </div>
          <NumberedPagination
            page={page}
            pageSize={pageSize}
            total={lines.length}
            itemCount={pageLines.length}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </Card>
      )}
    </>
  );
}
