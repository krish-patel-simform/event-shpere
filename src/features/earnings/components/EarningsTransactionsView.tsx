"use client";

import { Receipt } from "lucide-react";
import type { ReactNode } from "react";
import {
  Button,
  Card,
  cn,
  DEFAULT_PAGE_SIZES,
  SourceBadge,
  type DataSource,
} from "@/src/core/ui";
import { formatMoney } from "@/src/features/payments";
import {
  TRANSACTION_LEDGER_TYPES,
  type EarningsLedgerLineDto,
} from "../schemas/earnings-transactions.schemas";
import {
  formatDay,
  formatShortDay,
  formatTime,
  PERIOD_LABEL,
  type Period,
} from "../utils/earnings-view";
import { BalanceBadge } from "./StatusBadges";
import { EarningsShell } from "./EarningsShell";

/** The Type filter's choice: Stripe filters by one ledger type, or none. */
export type LedgerTypeFilter =
  "all" | (typeof TRANSACTION_LEDGER_TYPES)[number];

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly EarningsLedgerLineDto[];
  /** Stripe says there are older lines after this page. */
  hasNext: boolean;
  /** Stripe says there are newer lines before this page. */
  hasPrevious: boolean;
  type: LedgerTypeFilter;
  period: Period;
  pageSize: number;
  /** An earlier, closed payout account exists: its lines are not listed, and the page says so. */
  hasClosedAccounts?: boolean;
  /** `live` once the lines come from Stripe. */
  source?: DataSource;
  onTypeChange: (type: LedgerTypeFilter) => void;
  onPeriodChange: (period: Period) => void;
  onNext: () => void;
  onPrevious: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
const TH = "px-4 py-2.5 font-semibold";

/** What each of Stripe's ledger types means for the organizer, in plain words. */
const TYPE_LABELS: Readonly<Record<string, string>> = {
  payment: "Payment received",
  payment_refund: "Refund to buyer",
  payout: "Payout to your bank",
};

const OPTION_LABELS: Readonly<Record<LedgerTypeFilter, string>> = {
  all: "All types",
  payment: "Payments received",
  payment_refund: "Refunds to buyers",
  payout: "Payouts to your bank",
};

/** A type Stripe adds later still reads well: "payout_failure" becomes "Payout failure". */
export function ledgerTypeLabel(type: string): string {
  // Own-keys lookup: a type named like an Object.prototype member must not hit the prototype.
  if (Object.hasOwn(TYPE_LABELS, type)) return TYPE_LABELS[type] ?? type;
  const words = type.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "+$90.00" or "−$90.00", with a real minus sign. */
function signed(cents: number): string {
  return `${cents < 0 ? "−" : "+"}${formatMoney(Math.abs(cents), { fixed: true })}`;
}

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

/**
 * The organizer's own Stripe ledger, one line per balance transaction, newest first: what came in,
 * what the platform kept, what it did to the organizer's balance (the "You receive" column is
 * Stripe's net), and whether the money is available yet. Stripe has no total and no page numbers,
 * so the list has Previous and Next only (Stripe's own cursor paging) and there is no search: a
 * ledger line names no buyer or event.
 */
export function EarningsTransactionsView({
  state,
  rows,
  hasNext,
  hasPrevious,
  type,
  period,
  pageSize,
  hasClosedAccounts = false,
  source = "static",
  onTypeChange,
  onPeriodChange,
  onNext,
  onPrevious,
  onPageSizeChange,
  onRetry,
}: Props) {
  const filtered = type !== "all" || period !== "all_time";

  return (
    <EarningsShell current="transactions">
      <Card flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <Field label="Type">
            <select
              value={type}
              onChange={(event) =>
                onTypeChange(event.target.value as LedgerTypeFilter)
              }
              className={SELECT}
            >
              {(["all", ...TRANSACTION_LEDGER_TYPES] as const).map((choice) => (
                <option key={choice} value={choice}>
                  {OPTION_LABELS[choice]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Period">
            <select
              value={period}
              onChange={(event) => onPeriodChange(event.target.value as Period)}
              className={SELECT}
            >
              {(
                [
                  "7_days",
                  "30_days",
                  "90_days",
                  "this_year",
                  "all_time",
                ] as const
              ).map((key) => (
                <option key={key} value={key}>
                  {PERIOD_LABEL[key]}
                </option>
              ))}
            </select>
          </Field>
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
            title="We could not load your transactions"
            text="Stripe may not be answering. Your money is not affected. Try again in a moment."
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        )}

        {state === "ready" && rows.length === 0 && (
          <Message
            title={filtered ? "No transactions match" : "No transactions yet"}
            text={
              filtered
                ? "Nothing of this type in this period. Try All types or a longer period."
                : "Payments, refunds and payouts for your account appear here."
            }
            action={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    onTypeChange("all");
                    onPeriodChange("all_time");
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        )}

        {state === "ready" && rows.length > 0 && (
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
                    Platform fee
                  </th>
                  <th scope="col" className={cn(TH, "text-right")}>
                    You receive
                  </th>
                  <th scope="col" className={TH}>
                    Balance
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
                      {row.platformFeeCents > 0
                        ? signed(-row.platformFeeCents)
                        : "—"}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                        row.netCents < 0 ? "text-danger" : "text-success",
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

      {hasClosedAccounts && state === "ready" && (
        <p className="text-sm text-muted">
          Transactions of an earlier, closed payout account are not listed here.
        </p>
      )}
      <p className="text-sm text-muted">
        This is your own Stripe ledger. Amount is what the line moved, Platform
        fee is what EventSphere kept, and You receive is what it did to your
        balance. A payment received is held briefly by Stripe, then becomes
        available and goes out in a payout. Stripe cannot count or search its
        ledger, so you can only go to the previous or next page.
      </p>
    </EarningsShell>
  );
}
