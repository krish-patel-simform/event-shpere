import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  NumberedPagination,
} from "@/src/core/ui";
import {
  RESPONSIVE_CELL,
  RESPONSIVE_ROW,
  RESPONSIVE_TABLE,
  RESPONSIVE_TBODY,
  RESPONSIVE_THEAD,
} from "@/src/core/ui/responsive-table";
import {
  PLATFORM_FEE_PAGE_SIZES,
  type PlatformFeeDto,
} from "../schemas/platform-fee.schemas";
import {
  formatFeeRecorded,
  formatFeeStart,
  STATUS_BADGE,
} from "../utils/platform-fee-display";
import { formatMoney } from "../utils/platform-fee-money";

const TH = "px-4 py-2.5 font-semibold";

/**
 * Every fee the admin ever set, newest first, with its status, one page at a time (the server
 * pages it: `AdminPlatformFee` asks for the page and hands the rows down). A change that has not
 * started can be cancelled from its row; a started one stays for good (payments point at it).
 */
export function FeeHistoryTable({
  rows,
  error,
  onRetry,
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onCancel,
}: {
  /** The rows of this page; `undefined` while the page is loading. */
  rows: readonly PlatformFeeDto[] | undefined;
  /** Set when this page could not be read. */
  error: ApiError | null;
  onRetry: () => void;
  /** Every fee there is (not just this page); `undefined` until the first answer. */
  total: number | undefined;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onCancel: (fee: PlatformFeeDto) => void;
}) {
  return (
    <div id="fee-history">
      <Card
        title="Fee history"
        description="Every change is kept, so old payments still show the fee they were charged."
        flush
      >
        {error ? (
          <div className="p-5">
            <Alert tone="error" title="We couldn't load the fee history">
              {error.message}
              <Button variant="secondary" onClick={onRetry} className="mt-3">
                Try again
              </Button>
            </Alert>
          </div>
        ) : rows === undefined ? (
          <div
            role="status"
            aria-label="Loading the fee history"
            className="animate-pulse space-y-3 p-5 motion-reduce:animate-none"
          >
            {Array.from({ length: Math.min(pageSize, 5) }, (_, row) => (
              <div key={row} className="h-10 rounded bg-surface-subtle" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-muted">
            No fee has been set yet. Your first change will appear here.
          </p>
        ) : (
          // A table from `md` up; on phones each row is a card (see responsive-table.ts).
          <div className="md:overflow-x-auto">
            <table className={RESPONSIVE_TABLE}>
              <thead className={RESPONSIVE_THEAD}>
                <tr>
                  <th scope="col" className={TH}>
                    Fee per ticket
                  </th>
                  <th scope="col" className={TH}>
                    Effective from
                  </th>
                  <th scope="col" className={TH}>
                    Status
                  </th>
                  <th scope="col" className={TH}>
                    Set by
                  </th>
                  <th scope="col" className={TH}>
                    Recorded
                  </th>
                  <th scope="col" className={`${TH} text-right`}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className={RESPONSIVE_TBODY}>
                {rows.map((fee) => {
                  const badge = STATUS_BADGE[fee.status];
                  return (
                    <tr key={fee.id} className={RESPONSIVE_ROW}>
                      <td
                        className={cn(RESPONSIVE_CELL, "font-semibold")}
                        data-label="Fee per ticket"
                      >
                        {formatMoney(fee.feeAmount, { fixed: true })}
                      </td>
                      <td
                        className={RESPONSIVE_CELL}
                        data-label="Effective from"
                      >
                        {formatFeeStart(fee.effectiveFrom)}
                      </td>
                      <td className={RESPONSIVE_CELL} data-label="Status">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className={RESPONSIVE_CELL} data-label="Set by">
                        {fee.createdByName ?? "—"}
                      </td>
                      <td
                        className={cn(RESPONSIVE_CELL, "text-muted")}
                        data-label="Recorded"
                      >
                        {formatFeeRecorded(fee.createdAt)}
                      </td>
                      <td className={cn(RESPONSIVE_CELL, "md:text-right")}>
                        {fee.status === "scheduled" && (
                          <button
                            type="button"
                            onClick={() => onCancel(fee)}
                            className="text-sm font-semibold text-danger hover:underline"
                          >
                            Cancel change
                            <span className="sr-only">
                              {" "}
                              to {formatMoney(fee.feeAmount)} from{" "}
                              {formatFeeStart(fee.effectiveFrom)}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {rows !== undefined && rows.length > 0 && total !== undefined && (
          <NumberedPagination
            page={page}
            pageSize={pageSize}
            total={total}
            itemCount={rows.length}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            pageSizes={PLATFORM_FEE_PAGE_SIZES}
          />
        )}
        <p className="border-t border-line px-4 py-3 text-sm text-muted">
          The current fee is the newest row whose effective date has passed.
        </p>
      </Card>
    </div>
  );
}
