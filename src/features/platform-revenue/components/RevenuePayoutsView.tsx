"use client";

import { Landmark } from "lucide-react";
import type { ReactNode } from "react";
import { formatWeekdayDay } from "@/src/core/format/format-india";
import {
  Button,
  Card,
  cn,
  DEFAULT_PAGE_SIZES,
  Kpi,
  SourceBadge,
  type DataSource,
} from "@/src/core/ui";
import {
  PayoutStatusBadge,
  PAYOUT_STATUS_LABEL,
} from "@/src/features/earnings";
import type {
  PlatformBalances,
  PlatformPayout,
  PayoutStatus,
} from "../types/revenue";
import {
  DEFAULT_PAYOUT_FILTERS,
  formatExact as exact,
  formatSigned as signed,
  type PayoutFilters,
} from "../utils/revenue-view";
import { RevenueShell } from "./RevenueShell";

type Props = {
  state: "ready" | "loading" | "error";
  rows: readonly PlatformPayout[];
  /** Stripe says there are older payouts after this page. */
  hasNext: boolean;
  /** Stripe says there are newer payouts before this page. */
  hasPrevious: boolean;
  /** The three balances; null while they could not be read (a dash is shown, never a zero). */
  balances: PlatformBalances | null;
  /** Why `balances` is empty, in a few words, for the notes under the dashes. */
  balancesNote?: string;
  /** `live` once the balances come from Stripe, `static` while they are sample data. */
  balancesSource?: DataSource;
  /** `live` once the rows come from Stripe, `static` while they are sample data. */
  source?: DataSource;
  filters: PayoutFilters;
  pageSize: number;
  now: Date;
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
 * The transfers from the EventSphere Stripe account to the platform bank, and the three balances
 * (available now, pending, in transit) they come from. These carry the platform fee minus Stripe's
 * cost: the organizers' money does not pass through here, it goes to their own accounts. Stripe has
 * no total and no page numbers, so the list has Previous and Next only (Stripe's own cursor paging).
 */
export function RevenuePayoutsView({
  state,
  rows,
  hasNext,
  hasPrevious,
  balances,
  balancesNote = "Waiting for Stripe",
  balancesSource = "static",
  source = "static",
  filters,
  pageSize,
  now,
  onFiltersChange,
  onNext,
  onPrevious,
  onPageSizeChange,
  onRetry,
}: Props) {
  const active = filters.status !== DEFAULT_PAYOUT_FILTERS.status;

  return (
    <RevenueShell
      current="payouts"
      range={filters.range}
      now={now}
      onRangeApply={(range) => onFiltersChange({ range })}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi
          label="Available now"
          badge={<SourceBadge source={balancesSource} />}
          value={balances ? signed(balances.availableCents) : "—"}
          note={
            !balances
              ? balancesNote
              : balances.availableGoesOutAt
                ? `Goes out on ${formatWeekdayDay(balances.availableGoesOutAt)}`
                : "Goes out in the next payout"
          }
          warn={(balances?.availableCents ?? 0) < 0}
        />
        <Kpi
          label="Pending"
          badge={<SourceBadge source={balancesSource} />}
          value={balances ? signed(balances.pendingCents) : "—"}
          note={balances ? "Held for a few days" : balancesNote}
        />
        <Kpi
          label="In transit"
          badge={<SourceBadge source={balancesSource} />}
          value={balances ? exact(balances.inTransitCents) : "—"}
          note={
            !balances
              ? balancesNote
              : balances.inTransitArrivesAt
                ? `Arrives ${formatWeekdayDay(balances.inTransitArrivesAt)}`
                : "Nothing on its way"
          }
        />
      </div>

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
            {[0, 1, 2].map((row) => (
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
            title="We could not load the payouts"
            text="No money is affected. Check your connection and try again."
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
              active ? "No payouts match" : "No payouts in this date range"
            }
            text={
              active
                ? "Change the status or the date range to see more."
                : "Payouts appear here once Stripe sends money to the platform bank."
            }
            action={
              active ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    onFiltersChange({
                      ...DEFAULT_PAYOUT_FILTERS,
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
                      Lines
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
                        <code className="text-xs">{row.id.slice(0, 10)}…</code>
                        <div>
                          <button
                            type="button"
                            disabled
                            title="Needs the Stripe dashboard link (not built yet)"
                            className="text-sm font-semibold text-brand disabled:cursor-not-allowed disabled:text-muted"
                          >
                            View in Stripe
                          </button>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatWeekdayDay(row.sentAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {row.arrivesAt ? (
                          <>
                            {formatWeekdayDay(row.arrivesAt)}
                            {row.status === "in_transit" && (
                              <span className="text-muted"> (expected)</span>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {row.lineCount ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                        {exact(row.amountCents)}
                      </td>
                      <td className="px-4 py-3">{row.bankLabel}</td>
                      <td className="px-4 py-3">
                        <PayoutStatusBadge status={row.status} />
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

      <p className="text-sm text-muted">
        These are transfers from the EventSphere Stripe account to the platform
        bank account. They carry the platform fee minus Stripe&apos;s cost. A
        line in Transactions is &ldquo;Paid out&rdquo; once it is inside one of
        these. Organizers&apos; money does not pass through here: it goes to
        their own Stripe accounts. Stripe cannot count its payouts, so you can
        only go to the previous or next page.
      </p>
    </RevenueShell>
  );
}
