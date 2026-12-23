import { X } from "lucide-react";
import { SegmentedControl } from "@/src/core/ui";
import type {
  PublicEventPrice,
  PublicEventSort,
  PublicEventWhen,
} from "../schemas/event-public.schemas";

export type PriceFilter = PublicEventPrice | "all";

const WHEN_OPTIONS: readonly { key: PublicEventWhen; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past events" },
];

const PRICE_OPTIONS: readonly { key: PriceFilter; label: string }[] = [
  { key: "all", label: "Any price" },
  { key: "free", label: "Free" },
  { key: "paid", label: "Paid" },
];

const SORT_OPTIONS: readonly { value: PublicEventSort; label: string }[] = [
  { value: "soonest", label: "Date: soonest first" },
  { value: "latest", label: "Date: latest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "popular", label: "Most popular" },
];

/**
 * The filter bar above the grid: date and price as switches, the sort order on the right, and
 * "Clear all" once something differs from the defaults. Controlled: the page owns the values.
 * Every control is asked of the server (GET /api/events).
 */
export function PublicEventFilters({
  when,
  price,
  sort,
  onWhenChange,
  onPriceChange,
  onSortChange,
  onClear,
  canClear,
}: {
  when: PublicEventWhen;
  price: PriceFilter;
  sort: PublicEventSort;
  onWhenChange: (when: PublicEventWhen) => void;
  onPriceChange: (price: PriceFilter) => void;
  onSortChange: (sort: PublicEventSort) => void;
  onClear: () => void;
  /** Something differs from the defaults, so "Clear all" does something. */
  canClear: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Filters"
      className="grid gap-3 rounded-xl border border-line bg-surface p-3 sm:flex sm:flex-wrap sm:items-center"
    >
      <SegmentedControl
        label="Date"
        options={WHEN_OPTIONS}
        value={when}
        onChange={onWhenChange}
        className="w-full sm:w-auto"
      />
      <SegmentedControl
        label="Price"
        options={PRICE_OPTIONS}
        value={price}
        onChange={onPriceChange}
        className="w-full sm:w-auto"
      />
      {canClear && (
        <button
          type="button"
          onClick={onClear}
          className="order-last inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-sm sm:order-none font-semibold text-link hover:bg-surface-subtle"
        >
          <X aria-hidden="true" className="size-4" />
          Clear all
        </button>
      )}

      <select
        aria-label="Sort events"
        value={sort}
        onChange={(event) =>
          onSortChange(event.target.value as PublicEventSort)
        }
        // py-1.5 + text-sm = the same 34px height as the switches beside it.
        className="w-full rounded-md sm:ml-auto sm:w-auto border border-field bg-surface px-3 py-1.5 text-sm font-semibold"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
