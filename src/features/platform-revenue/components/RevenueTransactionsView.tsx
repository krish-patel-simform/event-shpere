"use client";

import { Receipt } from "lucide-react";
import type { ReactNode } from "react";
import {
  formatDay,
  formatShortDay,
  formatTime,
} from "@/src/core/format/format-india";
import { Button, Card, cn, NumberedPagination, SearchBox } from "@/src/core/ui";
import { BalanceBadge } from "@/src/features/earnings";
import type { RevenueTransaction } from "../types/revenue";
import {
  DEFAULT_TRANSACTION_FILTERS,
  describeTransactionFilters,
  formatSigned as signed,
  hasActiveTransactionFilters,
  type DateRange,
  type TransactionFilters,
} from "../utils/revenue-view";
import { RevenueShell } from "./RevenueShell";

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly RevenueTransaction[];
  total: number;
  transactionCount: number;
  payoutCount: number;
  organizers: readonly { id: string; name: string }[];
  filters: TransactionFilters;
  page: number;
  pageSize: number;
  now: Date;
  onFiltersChange: (change: Partial<TransactionFilters>) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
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
    <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
      <Receipt aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}

/** "Event ticket · DevFest Gujarat 2027 · Gujarat Tech Community", with "Fee returned · " in front of a refund. */
function describe(row: RevenueTransaction): string {
  const what =
    row.itemKind === "session_seat"
      ? `Session seat · ${row.title} · ${row.eventTitle}`
      : `Event ticket · ${row.eventTitle}`;
  return `${row.kind === "refund" ? "Fee returned · " : ""}${what} · ${row.organizerName}`;
}

function paidOutNote(row: RevenueTransaction): string | null {
  if (row.paidOut === "pending" && row.availableOn)
    return `Available ${formatShortDay(row.availableOn)}`;
  if (row.paidOut === "available") return "In the next payout";
  return null;
}

/**
 * One line per payment and per refund on the platform: what the attendee was charged, what goes to
 * the organizer, the fee EventSphere keeps, Stripe's cost and the net, and whether that net has
 * reached the platform bank. A full refund returns the fee but not Stripe's cost.
 */
export function RevenueTransactionsView({
  state,
  rows,
  total,
  transactionCount,
  payoutCount,
  organizers,
  filters,
  page,
  pageSize,
  now,
  onFiltersChange,
  onPageChange,
  onPageSizeChange,
  onRetry,
}: Props) {
  const active = hasActiveTransactionFilters(filters);
  const organizerName =
    organizers.find((org) => org.id === filters.organizer)?.name ?? null;
  const applyRange = (range: DateRange) => onFiltersChange({ range });

  return (
    <RevenueShell
      current="transactions"
      transactionCount={transactionCount}
      payoutCount={payoutCount}
      range={filters.range}
      now={now}
      onRangeApply={applyRange}
    >
      <Card flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <SearchBox
            label="Search transactions"
            placeholder="Search by buyer, event or organizer"
            value={filters.search}
            onChange={(search) => onFiltersChange({ search })}
          />
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Type
            <select
              value={filters.type}
              onChange={(event) =>
                onFiltersChange({
                  type: event.target.value as TransactionFilters["type"],
                })
              }
              className={SELECT}
            >
              <option value="all">All types</option>
              <option value="payment">Payments</option>
              <option value="refund">Refunds</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Organizer
            <select
              value={filters.organizer}
              onChange={(event) =>
                onFiltersChange({ organizer: event.target.value })
              }
              className={SELECT}
            >
              <option value="all">All organizers</option>
              {organizers.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Paid out?
            <select
              value={filters.paidOut}
              onChange={(event) =>
                onFiltersChange({
                  paidOut: event.target.value as TransactionFilters["paidOut"],
                })
              }
              className={SELECT}
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="available">Available</option>
              <option value="paid_out">Paid out</option>
            </select>
          </label>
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
            title="We could not load platform revenue"
            text="No money is affected. Check your connection and try again."
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        )}

        {state === "ready" && total === 0 && (
          <Message
            title={
              active
                ? "No transactions match"
                : "No transactions in this date range"
            }
            text={
              active
                ? describeTransactionFilters(filters, organizerName)
                : "Payments and refunds appear here once attendees pay."
            }
            action={
              active ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    onFiltersChange({
                      ...DEFAULT_TRANSACTION_FILTERS,
                      range: filters.range,
                    })
                  }
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        )}

        {state === "ready" && total > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className={TH}>
                      Date
                    </th>
                    <th scope="col" className={TH}>
                      Payment
                    </th>
                    <th scope="col" className={TH}>
                      Type
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Charged
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Organizer
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Fee
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Stripe cost
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Net
                    </th>
                    <th scope="col" className={TH}>
                      Paid out?
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const note = paidOutNote(row);
                    return (
                      <tr
                        key={row.id}
                        className="border-t border-line align-top"
                      >
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="font-semibold">
                            {formatDay(row.occurredAt)}
                          </div>
                          <div className="text-muted">
                            {formatTime(row.occurredAt)}
                          </div>
                        </td>
                        <td className="min-w-56 px-4 py-3">
                          <div className="font-semibold">{row.buyer}</div>
                          <div className="text-muted">{describe(row)}</div>
                        </td>
                        <td className="px-4 py-3">
                          {row.kind === "refund" ? "Refund" : "Payment"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          {signed(row.chargedCents)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          {signed(row.organizerCents)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          {signed(row.feeCents)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">
                          {row.stripeCostCents === null
                            ? "—"
                            : signed(row.stripeCostCents)}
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
                          <BalanceBadge status={row.paidOut} />
                          {note && (
                            <div className="mt-1 text-muted">{note}</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <NumberedPagination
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
        One line per payment and per refund. Charged is what the attendee paid.
        Organizer is what goes to their account. Fee is what EventSphere keeps.
        Net is the fee minus Stripe&apos;s cost. A full refund returns the fee
        but not Stripe&apos;s cost. Paid out? shows whether the net amount has
        reached the platform bank.
      </p>
    </RevenueShell>
  );
}
