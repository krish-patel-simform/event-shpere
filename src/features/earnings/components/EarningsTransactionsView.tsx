"use client";

import { Receipt } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, Card, cn, NumberedPagination, SearchBox } from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import { payoutPath } from "../routes";
import type { TransactionRow } from "../types/earnings";
import {
  DEFAULT_TRANSACTION_FILTERS,
  describeTransactionFilters,
  formatDay,
  formatShortDay,
  formatTime,
  hasActiveTransactionFilters,
  PERIOD_LABEL,
  type Period,
  type TransactionFilters,
} from "../utils/earnings-view";
import { BalanceBadge } from "./StatusBadges";
import { EarningsShell } from "./EarningsShell";

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly TransactionRow[];
  total: number;
  /** The tab counts. */
  transactionCount: number;
  payoutCount: number;
  eventTitles: readonly string[];
  filters: TransactionFilters;
  page: number;
  pageSize: number;
  onFiltersChange: (change: Partial<TransactionFilters>) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
const TH = "px-4 py-2.5 font-semibold";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      {children}
    </label>
  );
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

/** "Event ticket · DevFest Gujarat 2027" or "Session seat · Hands-on: Type-safe APIs · DevFest Gujarat 2027". */
function describe(row: TransactionRow): string {
  return row.itemKind === "session_seat"
    ? `Session seat · ${row.title} · ${row.eventTitle}`
    : `Event ticket · ${row.eventTitle}`;
}

/** The note under a line's balance badge: when pending money becomes available, and so on. */
function balanceNote(row: TransactionRow): string | null {
  if (row.balance === "pending" && row.availableOn) {
    return `Available ${formatShortDay(row.availableOn)}`;
  }
  if (row.balance === "available") return "In the next payout";
  return null;
}

/**
 * Every payment and refund of the organizer's events, newest first, each with where its money is:
 * pending (held a few days), available (goes out in the next payout) or paid out (with the payout
 * that carried it). The amount is the price the organizer receives, never the platform fee.
 */
export function EarningsTransactionsView({
  state,
  rows,
  total,
  transactionCount,
  payoutCount,
  eventTitles,
  filters,
  page,
  pageSize,
  onFiltersChange,
  onPageChange,
  onPageSizeChange,
  onRetry,
}: Props) {
  const active = hasActiveTransactionFilters(filters);

  return (
    <EarningsShell
      current="transactions"
      transactionCount={transactionCount}
      payoutCount={payoutCount}
    >
      <Card flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <SearchBox
            label="Search transactions"
            placeholder="Search by buyer, session or event"
            value={filters.search}
            onChange={(search) => onFiltersChange({ search })}
          />
          <Field label="Type">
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
          </Field>
          <Field label="Balance">
            <select
              value={filters.balance}
              onChange={(event) =>
                onFiltersChange({
                  balance: event.target.value as TransactionFilters["balance"],
                })
              }
              className={SELECT}
            >
              <option value="all">All balances</option>
              <option value="pending">Pending</option>
              <option value="available">Available</option>
              <option value="paid_out">Paid out</option>
            </select>
          </Field>
          <Field label="Event">
            <select
              value={filters.event}
              onChange={(event) =>
                onFiltersChange({ event: event.target.value })
              }
              className={SELECT}
            >
              <option value="all">All events</option>
              {eventTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Period">
            <select
              value={filters.period}
              onChange={(event) =>
                onFiltersChange({ period: event.target.value as Period })
              }
              className={SELECT}
            >
              {(Object.keys(PERIOD_LABEL) as Period[]).map((key) => (
                <option key={key} value={key}>
                  {PERIOD_LABEL[key]}
                </option>
              ))}
            </select>
          </Field>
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
            title="We could not load your transactions"
            text="Your money is not affected. Check your connection and try again."
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        )}

        {state === "ready" && total === 0 && (
          <Message
            title={active ? "No transactions match" : "No transactions yet"}
            text={
              active
                ? describeTransactionFilters(filters)
                : "Payments and refunds for your tickets and seats appear here."
            }
            action={
              active ? (
                <Button
                  variant="secondary"
                  onClick={() => onFiltersChange(DEFAULT_TRANSACTION_FILTERS)}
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
                      Description
                    </th>
                    <th scope="col" className={TH}>
                      Type
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Amount
                    </th>
                    <th scope="col" className={TH}>
                      Balance
                    </th>
                    <th scope="col" className={TH}>
                      Payout
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const note = balanceNote(row);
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
                        <td className="px-4 py-3">
                          <div className="font-semibold">{row.who}</div>
                          <div className="text-muted">{describe(row)}</div>
                        </td>
                        <td className="px-4 py-3">
                          {row.kind === "refund" ? "Refund" : "Payment"}
                        </td>
                        <td
                          className={cn(
                            "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                            row.amountCents > 0
                              ? "text-success"
                              : "text-danger",
                          )}
                        >
                          {row.amountCents > 0 ? "+" : "−"}
                          {formatMoney(Math.abs(row.amountCents))}
                        </td>
                        <td className="px-4 py-3">
                          <BalanceBadge status={row.balance} />
                          {note && (
                            <div className="mt-1 text-muted">{note}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.payoutId ? (
                            <Link
                              href={payoutPath(row.payoutId)}
                              className="font-semibold text-link hover:underline"
                            >
                              <code className="text-xs">
                                {row.payoutId.slice(0, 10)}…
                              </code>
                            </Link>
                          ) : (
                            <span className="text-muted">—</span>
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
        Each payment and each refund is one line, newest first. Pending money is
        held briefly by Stripe. Available money goes out in the next payout.
        Paid out lines link to the payout that carried them.
      </p>
    </EarningsShell>
  );
}
