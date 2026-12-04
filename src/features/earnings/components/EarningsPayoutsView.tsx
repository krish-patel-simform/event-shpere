"use client";

import { Landmark } from "lucide-react";
import Link from "next/link";
import {
  Button,
  CursorListCard,
  FilterSelect,
  type DataColumn,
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
  /** Reads the page again: the Refresh button appears when this is given. */
  onRefresh?: () => void;
  /** True while a Refresh is running: the list is replaced by its skeleton. */
  refreshing?: boolean;
};

const STATUSES: PayoutStatus[] = [
  "pending",
  "in_transit",
  "paid",
  "failed",
  "canceled",
];

const STATUS_OPTIONS: { value: PayoutFilters["status"]; label: string }[] = [
  { value: "all", label: "All statuses" },
  ...STATUSES.map((status) => ({
    value: status,
    label: PAYOUT_STATUS_LABEL[status],
  })),
];

// "Custom range" has no date inputs yet, so it is not offered.
const PERIOD_OPTIONS = (Object.keys(PERIOD_LABEL) as Period[])
  .filter((key) => key !== "custom")
  .map((key) => ({ value: key, label: PERIOD_LABEL[key] }));

const COLUMNS: DataColumn<PayoutRow>[] = [
  {
    key: "payout",
    header: "Payout",
    cell: (row) => (
      <Link
        href={payoutPath(row.id)}
        className="font-semibold text-link hover:underline"
        aria-label={`Open payout ${row.id}`}
      >
        <code className="text-xs">{row.id.slice(0, 10)}…</code>
      </Link>
    ),
  },
  {
    key: "sent",
    header: "Sent",
    cellClassName: "whitespace-nowrap",
    cell: (row) => formatDay(row.sentAt),
  },
  {
    key: "arrives",
    header: "Arrives",
    cellClassName: "whitespace-nowrap",
    cell: (row) =>
      row.arrivesAt ? (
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
      ),
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cellClassName: "whitespace-nowrap font-semibold tabular-nums",
    cell: (row) => formatMoney(row.amountCents),
  },
  { key: "bank", header: "Bank account", cell: (row) => row.bankLabel },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <>
        <PayoutStatusBadge status={row.status} />
        {row.status === "failed" && (
          <p className="mt-1 max-w-xs text-muted">
            Your bank could not accept it. The money went back to your balance
            and was added to the next payout.
            {row.failureMessage && (
              <span className="mt-1 block">Reason: {row.failureMessage}</span>
            )}
          </p>
        )}
      </>
    ),
  },
];

const LOADING = {
  label: "Loading payouts",
  rows: 4,
  cells: ["h-8 flex-1", "h-8 w-24"],
};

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
  onRefresh,
  refreshing = false,
}: Props) {
  const active =
    filters.status !== DEFAULT_PAYOUT_FILTERS.status ||
    filters.period !== DEFAULT_PAYOUT_FILTERS.period;

  return (
    <EarningsShell
      current="payouts"
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <CursorListCard
        state={state}
        rows={rows}
        columns={COLUMNS}
        getRowKey={(row) => row.id}
        icon={Landmark}
        source={source}
        filters={
          <>
            <FilterSelect
              label="Status"
              value={filters.status}
              options={STATUS_OPTIONS}
              onChange={(status) => onFiltersChange({ status })}
            />
            <FilterSelect
              label="Period"
              value={filters.period}
              options={PERIOD_OPTIONS}
              onChange={(period) => onFiltersChange({ period })}
            />
          </>
        }
        loading={LOADING}
        error={{
          title: "We could not load your payouts",
          text: "Your money is not affected. Check your connection and try again.",
        }}
        empty={{
          title: active ? "No payouts match" : "No payouts yet",
          text: active
            ? "Change the status or the period to see more."
            : "Payouts appear here once Stripe sends your first one.",
          action: active ? (
            <Button
              variant="secondary"
              onClick={() => onFiltersChange(DEFAULT_PAYOUT_FILTERS)}
            >
              Clear filters
            </Button>
          ) : undefined,
        }}
        onRetry={onRetry}
        pagination={{
          noun: { one: "payout", other: "payouts" },
          pageSize,
          hasPrevious,
          hasNext,
          onPageSizeChange,
          onPrevious,
          onNext,
        }}
      />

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
