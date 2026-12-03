import { formatCount } from "../format/format-number";
import { Button } from "./Button";
import { cn } from "./cn";
import { pageCountOf, pageNumbers } from "./page-numbers";

/** The page sizes a list offers unless it says otherwise. */
export const DEFAULT_PAGE_SIZES = [10, 25, 50] as const;

/**
 * "Showing 11–14 of 14", rows per page, and numbered pages. Pages start at 1. TablePagination has
 * only Previous and Next; this one is for the lists that need page numbers and a page size (the
 * money lists: history, earnings, revenue).
 */
export function NumberedPagination({
  page,
  pageSize,
  total,
  itemCount,
  onPageChange,
  onPageSizeChange,
  pageSizes = DEFAULT_PAGE_SIZES,
}: {
  page: number;
  pageSize: number;
  total: number;
  /** Rows on this page (the last page can be short). */
  itemCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  pageSizes?: readonly number[];
}) {
  const pageCount = pageCountOf(total, pageSize);
  const first = itemCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = itemCount === 0 ? 0 : first + itemCount - 1;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"
    >
      <p className="text-muted">
        Showing {formatCount(first)}–{formatCount(last)} of {formatCount(total)}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-muted">
          Rows per page
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="rounded-md border border-field bg-surface px-2 py-1.5 text-foreground"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </Button>
          {pageNumbers(page, pageCount).map((entry, index) =>
            entry === "gap" ? (
              <span
                key={`gap-${index}`}
                aria-hidden="true"
                className="px-1 text-muted"
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                aria-label={`Page ${entry}`}
                aria-current={entry === page ? "page" : undefined}
                onClick={() => onPageChange(entry)}
                className={cn(
                  "min-w-9 rounded-md border px-2 py-2 text-sm font-semibold",
                  entry === page
                    ? "border-brand bg-brand text-brand-foreground"
                    : "border-field bg-surface hover:bg-surface-subtle",
                )}
              >
                {entry}
              </button>
            ),
          )}
          <Button
            variant="secondary"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </nav>
  );
}
