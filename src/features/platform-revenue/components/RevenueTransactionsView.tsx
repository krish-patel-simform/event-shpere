"use client";

import { Receipt } from "lucide-react";
import type { ReactNode } from "react";
import {
  formatDay,
  formatShortDay,
  formatTime,
} from "@/src/core/format/format-india";
import {
  Button,
  Card,
  cn,
  DEFAULT_PAGE_SIZES,
  SourceBadge,
  type DataSource,
} from "@/src/core/ui";
import { BalanceBadge } from "@/src/features/earnings";
import {
  REVENUE_LEDGER_TYPES,
  type RevenueLedgerLineDto,
} from "../schemas/revenue-transactions.schemas";
import { formatSigned as signed, type DateRange } from "../utils/revenue-view";
import { RevenueShell } from "./RevenueShell";

/** The Type filter's choice: Stripe filters by one ledger type, or none. */
export type LedgerTypeFilter = "all" | (typeof REVENUE_LEDGER_TYPES)[number];

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly RevenueLedgerLineDto[];
  /** Stripe says there are older lines after this page. */
  hasNext: boolean;
  /** Stripe says there are newer lines before this page. */
  hasPrevious: boolean;
  type: LedgerTypeFilter;
  range: DateRange;
  pageSize: number;
  now: Date;
  /** `live` once the lines come from Stripe, `static` while they are sample data. */
  source?: DataSource;
  onTypeChange: (type: LedgerTypeFilter) => void;
  onRangeApply: (range: DateRange) => void;
  onNext: () => void;
  onPrevious: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
const TH = "px-4 py-2.5 font-semibold";

/** What each of Stripe's ledger types means for EventSphere, in plain words. */
const TYPE_LABELS: Readonly<Record<string, string>> = {
  charge: "Payment received",
  refund: "Refund to buyer",
  application_fee: "Platform fee kept",
  application_fee_refund: "Platform fee returned",
  transfer: "Sent to organizer",
  transfer_refund: "Taken back from organizer",
  payout: "Payout to bank",
};

const OPTION_LABELS: Readonly<Record<LedgerTypeFilter, string>> = {
  all: "All types",
  charge: "Payments received",
  refund: "Refunds to buyers",
  application_fee: "Platform fees kept",
  application_fee_refund: "Platform fees returned",
  transfer: "Sent to organizers",
  transfer_refund: "Taken back from organizers",
  payout: "Payouts to bank",
};

/** A type Stripe adds later still reads well: "payout_failure" becomes "Payout failure". */
export function ledgerTypeLabel(type: string): string {
  // Own-keys lookup: a type named like an Object.prototype member must not hit the prototype.
  if (Object.hasOwn(TYPE_LABELS, type)) return TYPE_LABELS[type] ?? type;
  const words = type.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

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
    <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
      <Receipt aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}

/**
 * The platform's own Stripe ledger, one line per balance transaction, newest first: what came in,
 * what Stripe charged, what it did to the balance, and whether the money is available yet. Stripe
 * has no total and no page numbers, so the list has Previous and Next only (Stripe's own cursor
 * paging) and there is no search: a ledger line names no buyer or organizer.
 */
export function RevenueTransactionsView({
  state,
  rows,
  hasNext,
  hasPrevious,
  type,
  range,
  pageSize,
  now,
  source = "static",
  onTypeChange,
  onRangeApply,
  onNext,
  onPrevious,
  onPageSizeChange,
  onRetry,
}: Props) {
  return (
    <RevenueShell
      current="transactions"
      range={range}
      now={now}
      onRangeApply={onRangeApply}
    >
      <Card flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Type
            <select
              value={type}
              onChange={(event) =>
                onTypeChange(event.target.value as LedgerTypeFilter)
              }
              className={SELECT}
            >
              {(["all", ...REVENUE_LEDGER_TYPES] as const).map((choice) => (
                <option key={choice} value={choice}>
                  {OPTION_LABELS[choice]}
                </option>
              ))}
            </select>
          </label>
          <span className="ml-auto self-center">
            <SourceBadge source={source} />
          </span>
        </div>

        {state === "loading" && (
          <div
            role="status"
            aria-label="Loading transactions"
            className="divide-y divide-line"
          >
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex animate-pulse gap-4 px-5 py-4">
                <div className="h-10 w-24 rounded bg-surface-subtle" />
                <div className="h-10 flex-1 rounded bg-surface-subtle" />
                <div className="h-10 w-20 rounded bg-surface-subtle" />
              </div>
            ))}
            <p className="sr-only">Loading transactions…</p>
          </div>
        )}

        {state === "error" && (
          <Message
            title="We could not load the transactions"
            text="Stripe may not be answering. No money is affected. Try again in a moment."
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        )}

        {state === "ready" && rows.length === 0 && (
          <Message
            title={
              type === "all"
                ? "No transactions in this date range"
                : "No transactions of this type"
            }
            text={
              type === "all"
                ? "Stripe lists a payment, a fee or a refund here once it happens."
                : "Nothing of this type in this date range. Try All types or a wider range."
            }
            action={
              type === "all" ? undefined : (
                <Button variant="secondary" onClick={() => onTypeChange("all")}>
                  Show all types
                </Button>
              )
            }
          />
        )}

        {state === "ready" && rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className={TH}>
                      Date
                    </th>
                    <th scope="col" className={TH}>
                      Type
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Amount
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Stripe cost
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Net
                    </th>
                    <th scope="col" className={TH}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-line align-top">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-semibold">
                          {formatDay(row.createdAt)}
                        </div>
                        <div className="text-muted">
                          {formatTime(row.createdAt)}
                        </div>
                      </td>
                      <td className="min-w-48 px-4 py-3 font-semibold">
                        {ledgerTypeLabel(row.type)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                        {signed(row.amountCents)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                        {row.stripeCostCents > 0
                          ? signed(-row.stripeCostCents)
                          : "—"}
                      </td>
                      <td
                        className={cn(
                          "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                          row.netCents < 0 && "text-danger",
                        )}
                      >
                        {signed(row.netCents)}
                      </td>
                      <td className="px-4 py-3">
                        <BalanceBadge status={row.status} />
                        {row.status === "pending" && (
                          <div className="mt-1 text-muted">
                            Available {formatShortDay(row.availableOn)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {state === "ready" && (hasPrevious || hasNext || rows.length > 0) && (
          <nav
            aria-label="Pagination"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"
          >
            <p className="text-muted">
              {rows.length} {rows.length === 1 ? "line" : "lines"} on this page,
              newest first
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-muted">
                Rows per page
                <select
                  value={pageSize}
                  onChange={(event) =>
                    onPageSizeChange(Number(event.target.value))
                  }
                  className="rounded-md border border-field bg-surface px-2 py-1.5 text-foreground"
                >
                  {DEFAULT_PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex gap-1.5">
                <Button
                  variant="secondary"
                  disabled={!hasPrevious}
                  onClick={onPrevious}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={!hasNext}
                  onClick={onNext}
                >
                  Next
                </Button>
              </div>
            </div>
          </nav>
        )}
      </Card>

      <p className="text-sm text-muted">
        This is the EventSphere account&apos;s own Stripe ledger. Amount is what
        moved, Stripe cost is what Stripe charged on that line, and Net is what
        it did to the balance. A payment received is followed by money sent to
        the organizer and the platform fee kept. Stripe cannot count or search
        its ledger, so you can only go to the previous or next page.
      </p>
    </RevenueShell>
  );
}
