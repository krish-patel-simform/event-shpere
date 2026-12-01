"use client";

import { Receipt, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { zonedParts } from "@/src/core/format/format-zoned";
import { Alert, Button, buttonStyles, Card, Kpi } from "@/src/core/ui";
import { checkoutPath, formatMoney } from "@/src/features/payments";
import type {
  PaymentHistoryLineDto,
  PaymentHistorySummaryDto,
  WaitingPaymentDto,
} from "../schemas/payment-history.schemas";
import {
  describeFilters,
  hasActiveFilters,
  HISTORY_TIME_ZONE,
  DEFAULT_FILTERS,
  type HistoryFilters,
} from "../utils/payment-history-view";
import { HistoryPagination } from "./HistoryPagination";
import { PaymentHistoryFilters } from "./PaymentHistoryFilters";
import { PaymentHistoryTable } from "./PaymentHistoryTable";

export type PaymentHistoryRole = "attendee" | "speaker";

type PaymentHistoryProps = {
  /** Decides the wording of the empty state: a speaker's own tickets are free, so never listed. */
  role: PaymentHistoryRole;
  /** "ready" shows the data; "loading" and "error" are the other two states every view needs. */
  state: "ready" | "loading" | "error";
  /** The lines of the current page. */
  rows: readonly PaymentHistoryLineDto[];
  /** All lines matching the filters, not just this page. */
  total: number;
  /** Undefined while loading: the figures show "—". */
  summary?: PaymentHistorySummaryDto;
  /** Payments whose seat is still held, shown as a banner with a way back to checkout. */
  waiting: readonly WaitingPaymentDto[];
  filters: HistoryFilters;
  page: number;
  pageSize: number;
  onFiltersChange: (change: Partial<HistoryFilters>) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  /** Retry after an error. */
  onRetry: () => void;
  /** Read the page again now (the Refresh button), and whether that read is running. */
  onRefresh: () => void;
  isRefreshing: boolean;
};

function LoadingRows() {
  return (
    <div
      role="status"
      aria-label="Loading your payments"
      className="divide-y divide-line"
    >
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex animate-pulse gap-4 px-5 py-4">
          <div className="h-10 w-24 rounded bg-surface-subtle" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/2 rounded bg-surface-subtle" />
            <div className="h-3 w-3/4 rounded bg-surface-subtle" />
          </div>
          <div className="h-10 w-20 rounded bg-surface-subtle" />
        </div>
      ))}
      <p className="sr-only">Loading your payments…</p>
    </div>
  );
}

function Message({
  title,
  children,
  action,
}: {
  title: string;
  children: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
      <Receipt aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{children}</p>
      {action}
    </div>
  );
}

/** "14:34", the time a seat hold ends, in India time. */
function timeOfDay(iso: string): string {
  const p = zonedParts(iso, HISTORY_TIME_ZONE);
  return `${p.hour}:${p.minute}`;
}

/**
 * "Payment history": every payment and refund of the signed-in buyer (an attendee or a speaker, who
 * pays for other people's events). Each payment and each refund is its own line. It shows what it
 * is given: the screen reads the API, holds the filters and the page, and passes them in.
 */
export function PaymentHistory({
  role,
  state,
  rows,
  total,
  summary,
  waiting,
  filters,
  page,
  pageSize,
  onFiltersChange,
  onPageChange,
  onPageSizeChange,
  onRetry,
  onRefresh,
  isRefreshing,
}: PaymentHistoryProps) {
  // Refunds the bank refused, among the lines on this page: the line says it too.
  const failedRefunds = rows.filter((row) => row.status === "refund_failed");
  const failedRefundAmount = failedRefunds.reduce(
    (sum, row) => sum + row.amount,
    0,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Payment history</h1>
          <p className="text-muted">
            Every payment and refund for your tickets and session seats. View or
            print your receipts.
          </p>
        </div>
        {/* A payment can be paid or refunded while the page is open: the person reads it again. */}
        <Button
          variant="secondary"
          onClick={onRefresh}
          isPending={isRefreshing}
        >
          {!isRefreshing && <RefreshCw aria-hidden="true" className="size-4" />}
          {isRefreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {waiting.length > 0 && (
        <Alert
          tone="warning"
          title={
            waiting.length === 1
              ? "1 payment is waiting for you"
              : `${waiting.length} payments are waiting for you`
          }
        >
          <ul className="space-y-2">
            {waiting.map((hold) => (
              <li
                key={hold.paymentId}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <p>
                  {hold.title}: your seat is held until{" "}
                  {timeOfDay(hold.holdEndsAt)}. After that it is released and
                  nothing is charged.
                </p>
                <Link
                  href={checkoutPath(hold.eventSlug, hold.paymentId)}
                  className={buttonStyles({ variant: "primary" })}
                >
                  Complete payment
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {failedRefunds.length > 0 && (
        <Alert
          tone="error"
          title={`We could not refund ${formatMoney(failedRefundAmount)} to your card`}
        >
          Your bank did not accept the refund, for example because the card was
          closed. Contact support and we will pay it another way.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi
          label="Paid"
          value={summary ? formatMoney(summary.paidAmount) : undefined}
          note={
            summary
              ? `${summary.paymentCount} payments · last 12 months`
              : "Last 12 months"
          }
        />
        <Kpi
          label="Refunded"
          value={summary ? formatMoney(summary.refundedAmount) : undefined}
          note={
            summary
              ? `${summary.refundCount} refunds received`
              : "Last 12 months"
          }
        />
        {summary && summary.refundInProgressCount > 0 ? (
          <Kpi
            label="Refund in progress"
            value={formatMoney(summary.refundInProgressAmount)}
            note={`${summary.refundInProgressCount} refund on its way`}
            warn
          />
        ) : (
          <Kpi
            label="Failed attempts"
            value={summary?.failedAttemptCount}
            note="Not charged"
          />
        )}
      </div>

      <Card flush>
        <PaymentHistoryFilters filters={filters} onChange={onFiltersChange} />

        {state === "loading" && <LoadingRows />}

        {state === "error" && (
          <Message
            title="We could not load your payments"
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          >
            Check your connection and try again. Your payments and receipts are
            safe.
          </Message>
        )}

        {state === "ready" && total === 0 && !hasActiveFilters(filters) && (
          <Message
            title={
              role === "speaker" ? "Nothing to show yet" : "No payments yet"
            }
            action={
              <Link
                href="/events"
                className={buttonStyles({ variant: "primary" })}
              >
                Browse events
              </Link>
            }
          >
            {role === "speaker"
              ? "Your complimentary speaker tickets are free, so they have no payment or receipt. Paid tickets and session seats you buy for other events appear here."
              : "When you pay for a ticket or a session seat, the payment and its receipt appear here. Free registrations are not listed."}
          </Message>
        )}

        {state === "ready" && total === 0 && hasActiveFilters(filters) && (
          <Message
            title="No payments match"
            action={
              <Button
                variant="secondary"
                onClick={() => onFiltersChange(DEFAULT_FILTERS)}
              >
                Clear filters
              </Button>
            }
          >
            {describeFilters(filters)}
          </Message>
        )}

        {state === "ready" && total > 0 && (
          <>
            <PaymentHistoryTable rows={rows} />
            <HistoryPagination
              page={page}
              pageSize={pageSize}
              total={total}
              itemCount={rows.length}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
            />
          </>
        )}
      </Card>

      <p className="text-sm text-muted">
        Payments show Succeeded, Partially refunded, Refunded or Failed. Each
        refund is its own line so you can see when the money went back. A failed
        payment is never charged and has no receipt. Refunds usually reach your
        card in 5 to 10 business days.
      </p>
    </div>
  );
}
