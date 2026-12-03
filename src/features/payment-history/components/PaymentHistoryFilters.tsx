import type { ReactNode } from "react";
import { SearchBox } from "@/src/core/ui";
import type {
  ActivityFilter,
  HistoryFilters,
  ItemFilter,
  PeriodFilter,
  StatusFilter,
} from "../utils/payment-history-view";

const SELECT =
  "rounded-md border border-field bg-surface px-3 py-2.5 text-sm text-foreground";
const DATE_INPUT =
  "rounded-md border border-field bg-surface px-3 py-2 text-sm text-foreground";

/** A labelled native select: the label sits above on the design, and is read by screen readers. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      {children}
    </label>
  );
}

/**
 * The bar above the history: search, activity, status, what it is for, and the period. It owns no
 * state: the page holds the filters and passes every change up, so a page change keeps them.
 */
export function PaymentHistoryFilters({
  filters,
  onChange,
}: {
  filters: HistoryFilters;
  onChange: (change: Partial<HistoryFilters>) => void;
}) {
  return (
    <div className="space-y-3 border-b border-line px-5 py-4">
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox
          label="Search payments"
          placeholder="Search by event, session or receipt number"
          value={filters.search}
          onChange={(search) => onChange({ search })}
        />
        <Field label="Activity">
          <select
            value={filters.activity}
            onChange={(event) =>
              onChange({ activity: event.target.value as ActivityFilter })
            }
            className={SELECT}
          >
            <option value="all">All activity</option>
            <option value="payments">Payments</option>
            <option value="refunds">Refunds</option>
          </select>
        </Field>
        <Field label="Status">
          <select
            value={filters.status}
            onChange={(event) =>
              onChange({ status: event.target.value as StatusFilter })
            }
            className={SELECT}
          >
            <option value="all">All statuses</option>
            <option value="succeeded">Succeeded</option>
            <option value="partially_refunded">Partially refunded</option>
            <option value="refunded">Refunded</option>
            <option value="refund_in_progress">Refund in progress</option>
            <option value="failed">Failed</option>
          </select>
        </Field>
        <Field label="For">
          <select
            value={filters.item}
            onChange={(event) =>
              onChange({ item: event.target.value as ItemFilter })
            }
            className={SELECT}
          >
            <option value="all">Events and sessions</option>
            <option value="event_ticket">Event tickets</option>
            <option value="session_seat">Session seats</option>
          </select>
        </Field>
        <Field label="Period">
          <select
            value={filters.period}
            onChange={(event) =>
              onChange({ period: event.target.value as PeriodFilter })
            }
            className={SELECT}
          >
            <option value="12_months">Last 12 months</option>
            <option value="30_days">Last 30 days</option>
            <option value="this_year">This year</option>
            <option value="custom">Custom range</option>
          </select>
        </Field>
      </div>

      {filters.period === "custom" && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="From">
            <input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) => onChange({ from: event.target.value })}
              className={DATE_INPUT}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(event) => onChange({ to: event.target.value })}
              className={DATE_INPUT}
            />
          </Field>
        </div>
      )}
    </div>
  );
}
