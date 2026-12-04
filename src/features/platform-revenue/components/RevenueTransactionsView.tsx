"use client";

import { Receipt } from "lucide-react";
import {
  formatDay,
  formatShortDay,
  formatTime,
} from "@/src/core/format/format-india";
import {
  Button,
  cn,
  CursorListCard,
  FilterSelect,
  type DataColumn,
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
  /** Reads the page again: the Refresh button appears when this is given. */
  onRefresh?: () => void;
  /** True while a Refresh is running: the list is replaced by its skeleton. */
  refreshing?: boolean;
};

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

const TYPE_OPTIONS = (["all", ...REVENUE_LEDGER_TYPES] as const).map(
  (choice) => ({ value: choice, label: OPTION_LABELS[choice] }),
);

/** A type Stripe adds later still reads well: "payout_failure" becomes "Payout failure". */
export function ledgerTypeLabel(type: string): string {
  // Own-keys lookup: a type named like an Object.prototype member must not hit the prototype.
  if (Object.hasOwn(TYPE_LABELS, type)) return TYPE_LABELS[type] ?? type;
  const words = type.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const COLUMNS: DataColumn<RevenueLedgerLineDto>[] = [
  {
    key: "date",
    header: "Date",
    cellClassName: "whitespace-nowrap",
    cell: (row) => (
      <>
        <div className="font-semibold">{formatDay(row.createdAt)}</div>
        <div className="text-muted">{formatTime(row.createdAt)}</div>
      </>
    ),
  },
  {
    key: "type",
    header: "Type",
    cellClassName: "min-w-48 font-semibold",
    cell: (row) => ledgerTypeLabel(row.type),
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cellClassName: "whitespace-nowrap tabular-nums",
    cell: (row) => signed(row.amountCents),
  },
  {
    key: "stripeCost",
    header: "Stripe cost",
    align: "right",
    cellClassName: "whitespace-nowrap tabular-nums text-muted",
    cell: (row) =>
      row.stripeCostCents > 0 ? signed(-row.stripeCostCents) : "—",
  },
  {
    key: "net",
    header: "Net",
    align: "right",
    cellClassName: (row) =>
      cn(
        "whitespace-nowrap font-semibold tabular-nums",
        row.netCents < 0 && "text-danger",
      ),
    cell: (row) => signed(row.netCents),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <>
        <BalanceBadge status={row.status} />
        {row.status === "pending" && (
          <div className="mt-1 text-muted">
            Available {formatShortDay(row.availableOn)}
          </div>
        )}
      </>
    ),
  },
];

const LOADING = {
  label: "Loading transactions",
  rows: 4,
  cells: ["h-10 w-24", "h-10 flex-1", "h-10 w-20"],
};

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
  onRefresh,
  refreshing = false,
}: Props) {
  return (
    <RevenueShell
      current="transactions"
      range={range}
      now={now}
      onRangeApply={onRangeApply}
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <CursorListCard
        state={state}
        rows={rows}
        columns={COLUMNS}
        getRowKey={(row) => row.id}
        icon={Receipt}
        source={source}
        filters={
          <FilterSelect
            label="Type"
            value={type}
            options={TYPE_OPTIONS}
            onChange={onTypeChange}
          />
        }
        loading={LOADING}
        error={{
          title: "We could not load the transactions",
          text: "Stripe may not be answering. No money is affected. Try again in a moment.",
        }}
        empty={{
          title:
            type === "all"
              ? "No transactions in this date range"
              : "No transactions of this type",
          text:
            type === "all"
              ? "Stripe lists a payment, a fee or a refund here once it happens."
              : "Nothing of this type in this date range. Try All types or a wider range.",
          action:
            type === "all" ? undefined : (
              <Button variant="secondary" onClick={() => onTypeChange("all")}>
                Show all types
              </Button>
            ),
        }}
        onRetry={onRetry}
        pagination={{
          noun: { one: "line", other: "lines" },
          pageSize,
          hasPrevious,
          hasNext,
          onPageSizeChange,
          onPrevious,
          onNext,
        }}
      />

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
