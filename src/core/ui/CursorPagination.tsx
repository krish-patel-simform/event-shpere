"use client";

import { Button } from "./Button";
import { DEFAULT_PAGE_SIZES } from "./NumberedPagination";

export type CursorPaginationProps = {
  /** What a row is called, for the count: `{ one: "payout", other: "payouts" }`. */
  noun: { one: string; other: string };
  /** How many rows this page has. */
  count: number;
  pageSize: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPageSizeChange: (pageSize: number) => void;
  onPrevious: () => void;
  onNext: () => void;
};

/**
 * Previous and Next with the page size, for a list that pages by cursor (Stripe's lists): there is
 * no total and no page number to show, only the rows on this page.
 */
export function CursorPagination({
  noun,
  count,
  pageSize,
  hasPrevious,
  hasNext,
  onPageSizeChange,
  onPrevious,
  onNext,
}: CursorPaginationProps) {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"
    >
      <p className="text-muted">
        {count} {count === 1 ? noun.one : noun.other} on this page, newest first
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-muted">
          Rows per page
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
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
          <Button variant="secondary" disabled={!hasNext} onClick={onNext}>
            Next
          </Button>
        </div>
      </div>
    </nav>
  );
}
