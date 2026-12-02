"use client";

import { Landmark } from "lucide-react";
import Link from "next/link";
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
import { payoutPath } from "../routes";
import type { PayoutRow, PayoutStatus } from "../types/earnings";
import {
  DEFAULT_PAYOUT_FILTERS,
  formatDay,
  formatWeekdayDay,
  PAYOUT_STATUS_LABEL,
  PERIOD_LABEL,
  type PayoutFilters,
  type Period,
} from "../utils/earnings-view";
import { EarningsShell } from "./EarningsShell";
import { PayoutStatusBadge } from "./StatusBadges";

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly PayoutRow[];
  /** Stripe says there are older payouts after this page. */
  hasNext: boolean;
  /** Stripe says there are newer payouts before this page. */
  hasPrevious: boolean;
  /** An earlier, closed payout account exists: its payouts are not listed, and the page says so. */
  hasClosedAccounts?: boolean;
  /** `live` once the rows come from Stripe, `static` while they are sample data. */
  source?: DataSource;
  filters: PayoutFilters;
  pageSize: number;
  onFiltersChange: (change: Partial<PayoutFilters>) => void;
  onNext: () => void;
  onPrevious: () => void;
  onPageSizeChange: (pageSize: number) => void;
  onRetry: () => void;
};

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
const TH = "px-4 py-2.5 font-semibold";
const STATUSES: PayoutStatus[] = [
  "pending",
  "in_transit",
  "paid",
  "failed",
  "canceled",
];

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
      <Landmark aria-hidden="true" className="size-8 text-brand" />
      <p className="text-base font-semibold">{title}</p>
      <p className="max-w-md text-muted">{text}</p>
      {action}
    </div>
  );
}

/**
 * The bank transfers Stripe made to the organizer: when each was sent, when it arrives, how much,
 * to which bank account, and whether it worked. A failed payout says why and that the money came
 * back to the balance. Open one to see the payments it carried. Stripe has no total and no page
 * numbers, so the list has Previous and Next only (Stripe's own cursor paging).
 */
export function EarningsPayoutsView({
  state,
  rows,
  hasNext,
  hasPrevious,
  hasClosedAccounts = false,
  source = "static",
  filters,
  pageSize,
  onFiltersChange,
  onNext,
  onPrevious,
  onPageSizeChange,
  onRetry,
}: Props) {
  const active =
    filters.status !== DEFAULT_PAYOUT_FILTERS.status ||
    filters.period !== DEFAULT_PAYOUT_FILTERS.period;

  return (
    <EarningsShell current="payouts">
      <Card flush>
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Status
            <select
              value={filters.status}
              onChange={(event) =>
                onFiltersChange({
                  status: event.target.value as PayoutFilters["status"],
                })
              }
              className={SELECT}
            >
              <option value="all">All statuses</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PAYOUT_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Period
            <select
              value={filters.period}
              onChange={(event) =>
                onFiltersChange({ period: event.target.value as Period })
              }
              className={SELECT}
            >
              {/* "Custom range" has no date inputs yet, so it is not offered. */}
              {(Object.keys(PERIOD_LABEL) as Period[])
                .filter((key) => key !== "custom")
                .map((key) => (
                  <option key={key} value={key}>
                    {PERIOD_LABEL[key]}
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
            aria-label="Loading payouts"
            className="divide-y divide-line"
          >
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex animate-pulse gap-4 px-5 py-4">
                <div className="h-8 flex-1 rounded bg-surface-subtle" />
                <div className="h-8 w-24 rounded bg-surface-subtle" />
              </div>
            ))}
            <p className="sr-only">Loading payouts…</p>
          </div>
        )}

        {state === "error" && (
          <Message
            title="We could not load your payouts"
            text="Your money is not affected. Check your connection and try again."
            action={
              <Button variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            }
          />
        )}

        {state === "ready" && rows.length === 0 && (
          <Message
            title={active ? "No payouts match" : "No payouts yet"}
            text={
              active
                ? "Change the status or the period to see more."
                : "Payouts appear here once Stripe sends your first one."
            }
            action={
              active ? (
                <Button
                  variant="secondary"
                  onClick={() => onFiltersChange(DEFAULT_PAYOUT_FILTERS)}
                >
                  Clear filters
                </Button>
              ) : undefined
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
                      Payout
                    </th>
                    <th scope="col" className={TH}>
                      Sent
                    </th>
                    <th scope="col" className={TH}>
                      Arrives
                    </th>
                    <th scope="col" className={cn(TH, "text-right")}>
                      Amount
                    </th>
                    <th scope="col" className={TH}>
                      Bank account
                    </th>
                    <th scope="col" className={TH}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-line align-top">
                      <td className="px-4 py-3">
                        <Link
                          href={payoutPath(row.id)}
                          className="font-semibold text-link hover:underline"
                          aria-label={`Open payout ${row.id}`}
                        >
                          <code className="text-xs">
                            {row.id.slice(0, 10)}…
                          </code>
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatDay(row.sentAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {row.arrivesAt ? (
                          <>
                            {row.status === "paid"
                              ? formatDay(row.arrivesAt)
                              : formatWeekdayDay(row.arrivesAt)}
                            {row.status === "in_transit" && (
                              <span className="text-muted"> (expected)</span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                        {formatMoney(row.amountCents)}
                      </td>
                      <td className="px-4 py-3">{row.bankLabel}</td>
                      <td className="px-4 py-3">
                        <PayoutStatusBadge status={row.status} />
                        {row.status === "failed" && (
                          <p className="mt-1 max-w-xs text-muted">
                            Your bank could not accept it. The money went back
                            to your balance and was added to the next payout.
                            {row.failureMessage && (
                              <span className="mt-1 block">
                                Reason: {row.failureMessage}
                              </span>
                            )}
                          </p>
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
              {rows.length} {rows.length === 1 ? "payout" : "payouts"} on this
              page, newest first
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
          Payouts of an earlier, closed payout account are not listed here.
        </p>
      )}

      <p className="text-sm text-muted">
        A payout is one bank transfer. It carries every payment that became
        available since the last one, minus refunds. Open a payout to see
        exactly which payments it holds. Bank transfers can take up to 3
        business days.
      </p>
    </EarningsShell>
  );
}
