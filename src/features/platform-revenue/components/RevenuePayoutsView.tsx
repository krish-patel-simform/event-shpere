"use client";

import { Landmark } from "lucide-react";
import type { ReactNode } from "react";
import { formatWeekdayDay } from "@/src/core/format/format-india";
import {
  Button,
  CursorListCard,
  FilterSelect,
  Kpi,
  SourceBadge,
  type DataColumn,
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
  /** How often Stripe pays the platform bank ("Daily", "Weekly on Fridays"); null when Stripe did not say. */
  scheduleLabel?: string | null;
  /** The "Change interval" button under the Payout interval tile; the container decides if it shows. */
  scheduleAction?: ReactNode;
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
  /** Reads the page again: the Refresh button appears when this is given. */
  onRefresh?: () => void;
  /** True while a Refresh is running: the page is replaced by its skeleton. */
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

const COLUMNS: DataColumn<PlatformPayout>[] = [
  {
    key: "payout",
    header: "Payout",
    cell: (row) => (
      <>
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
      </>
    ),
  },
  {
    key: "sent",
    header: "Sent",
    cellClassName: "whitespace-nowrap",
    cell: (row) => formatWeekdayDay(row.sentAt),
  },
  {
    key: "arrives",
    header: "Arrives",
    cellClassName: "whitespace-nowrap",
    cell: (row) =>
      row.arrivesAt ? (
        <>
          {formatWeekdayDay(row.arrivesAt)}
          {row.status === "in_transit" && (
            <span className="text-muted"> (expected)</span>
          )}
        </>
      ) : (
        "—"
      ),
  },
  {
    key: "lines",
    header: "Lines",
    align: "right",
    cellClassName: "tabular-nums",
    cell: (row) => row.lineCount ?? "—",
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cellClassName: "whitespace-nowrap font-semibold tabular-nums",
    cell: (row) => exact(row.amountCents),
  },
  { key: "bank", header: "Bank account", cell: (row) => row.bankLabel },
  {
    key: "status",
    header: "Status",
    cell: (row) => <PayoutStatusBadge status={row.status} />,
  },
];

const LOADING = {
  label: "Loading payouts",
  rows: 3,
  cells: ["h-8 flex-1", "h-8 w-24"],
};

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
  scheduleLabel = null,
  scheduleAction,
  source = "static",
  filters,
  pageSize,
  now,
  onFiltersChange,
  onNext,
  onPrevious,
  onPageSizeChange,
  onRetry,
  onRefresh,
  refreshing = false,
}: Props) {
  const active = filters.status !== DEFAULT_PAYOUT_FILTERS.status;

  return (
    <RevenueShell
      current="payouts"
      range={filters.range}
      now={now}
      onRangeApply={(range) => onFiltersChange({ range })}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
        <Kpi
          label="Payout interval"
          badge={<SourceBadge source={balancesSource} />}
          value={scheduleLabel ?? "—"}
          note={
            scheduleLabel
              ? "How often Stripe pays the platform bank"
              : balances
                ? "Stripe did not say"
                : balancesNote
          }
          action={scheduleAction}
        />
      </div>

      <CursorListCard
        state={state}
        rows={rows}
        columns={COLUMNS}
        getRowKey={(row) => row.id}
        icon={Landmark}
        source={source}
        filters={
          <FilterSelect
            label="Status"
            value={filters.status}
            options={STATUS_OPTIONS}
            onChange={(status) => onFiltersChange({ status })}
          />
        }
        loading={LOADING}
        error={{
          title: "We could not load the payouts",
          text: "No money is affected. Check your connection and try again.",
        }}
        empty={{
          title: active ? "No payouts match" : "No payouts in this date range",
          text: active
            ? "Change the status or the date range to see more."
            : "Payouts appear here once Stripe sends money to the platform bank.",
          action: active ? (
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
