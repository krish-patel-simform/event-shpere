"use client";

import { Receipt } from "lucide-react";
import {
  Button,
  cn,
  CursorListCard,
  FilterSelect,
  type DataColumn,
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
  /** Reads the page again: the Refresh button appears when this is given. */
  onRefresh?: () => void;
  /** True while a Refresh is running: the list is replaced by its skeleton. */
  refreshing?: boolean;
};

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

const TYPE_OPTIONS = (["all", ...TRANSACTION_LEDGER_TYPES] as const).map(
  (choice) => ({ value: choice, label: OPTION_LABELS[choice] }),
);

const PERIOD_OPTIONS = (
  ["7_days", "30_days", "90_days", "this_year", "all_time"] as const
).map((key) => ({ value: key, label: PERIOD_LABEL[key] }));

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

const COLUMNS: DataColumn<EarningsLedgerLineDto>[] = [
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
    key: "platformFee",
    header: "Platform fee",
    align: "right",
    cellClassName: "whitespace-nowrap tabular-nums text-muted",
    cell: (row) =>
      row.platformFeeCents > 0 ? signed(-row.platformFeeCents) : "—",
  },
  {
    key: "net",
    header: "You receive",
    align: "right",
    cellClassName: (row) =>
      cn(
        "whitespace-nowrap font-semibold tabular-nums",
        row.netCents < 0 ? "text-danger" : "text-success",
      ),
    cell: (row) => signed(row.netCents),
  },
  {
    key: "balance",
    header: "Balance",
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
  onRefresh,
  refreshing = false,
}: Props) {
  const filtered = type !== "all" || period !== "all_time";

  return (
    <EarningsShell
      current="transactions"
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
          <>
            <FilterSelect
              label="Type"
              value={type}
              options={TYPE_OPTIONS}
              onChange={onTypeChange}
            />
            <FilterSelect
              label="Period"
              value={period}
              options={PERIOD_OPTIONS}
              onChange={onPeriodChange}
            />
          </>
        }
        loading={LOADING}
        error={{
          title: "We could not load your transactions",
          text: "Stripe may not be answering. Your money is not affected. Try again in a moment.",
        }}
        empty={{
          title: filtered ? "No transactions match" : "No transactions yet",
          text: filtered
            ? "Nothing of this type in this period. Try All types or a longer period."
            : "Payments, refunds and payouts for your account appear here.",
          action: filtered ? (
            <Button
              variant="secondary"
              onClick={() => {
                onTypeChange("all");
                onPeriodChange("all_time");
              }}
            >
              Clear filters
            </Button>
          ) : undefined,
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
