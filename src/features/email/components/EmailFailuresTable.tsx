import Link from "next/link";
import { formatDate } from "@/src/core/format/format-date";
import { Badge, ClickableRow, cn, TablePagination } from "@/src/core/ui";
import {
  RESPONSIVE_CELL,
  RESPONSIVE_ROW,
  RESPONSIVE_TABLE,
  RESPONSIVE_TBODY,
  RESPONSIVE_THEAD,
} from "@/src/core/ui/responsive-table";
import { emailFailureHref } from "../routes";
import type { EmailDeadLetterListItemDto } from "../schemas/email-dead-letter.schemas";
import { emailTypeLabel } from "../utils/email-failure-display";

const TH = "px-4 py-2.5 font-semibold";

type EmailFailuresTableProps = {
  failures: readonly EmailDeadLetterListItemDto[];
  /** Failed emails in the whole queue. */
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
};

/**
 * The failed emails: one compact row each, newest first. A row only opens the email's own page:
 * the details, Retry and Discard are there.
 */
export function EmailFailuresTable({
  failures,
  total,
  page,
  pageSize,
  onPageChange,
}: EmailFailuresTableProps) {
  return (
    <>
      {/* A table from `md` up; on phones each row is a card (see responsive-table.ts). */}
      <div className="md:overflow-x-auto">
        <table className={RESPONSIVE_TABLE}>
          <thead className={RESPONSIVE_THEAD}>
            <tr>
              <th scope="col" className={TH}>
                Email
              </th>
              <th scope="col" className={TH}>
                Reason
              </th>
              <th scope="col" className={TH}>
                Attempts
              </th>
              <th scope="col" className={TH}>
                Last failed
              </th>
            </tr>
          </thead>
          <tbody className={RESPONSIVE_TBODY}>
            {failures.map((failure) => (
              <ClickableRow
                key={failure.id}
                className={cn(RESPONSIVE_ROW, "align-middle")}
              >
                <td className={RESPONSIVE_CELL}>
                  <Link
                    href={emailFailureHref(failure.id)}
                    data-row-link
                    className="font-semibold hover:underline"
                  >
                    {emailTypeLabel(failure.type)}
                  </Link>
                  <p className="text-muted">To {failure.recipient}</p>
                </td>
                <td className={RESPONSIVE_CELL} data-label="Reason">
                  <span className="line-clamp-2 break-words">
                    {failure.reason}
                  </span>
                </td>
                <td className={RESPONSIVE_CELL} data-label="Attempts">
                  <Badge tone={failure.attempts > 3 ? "danger" : "warning"}>
                    {failure.attempts}
                  </Badge>
                </td>
                <td
                  className={cn(RESPONSIVE_CELL, "md:whitespace-nowrap")}
                  data-label="Last failed"
                >
                  {formatDate(failure.failedAt, "long")}
                </td>
              </ClickableRow>
            ))}
          </tbody>
        </table>
      </div>
      <TablePagination
        page={page}
        pageSize={pageSize}
        total={total}
        itemCount={failures.length}
        onPageChange={onPageChange}
      />
    </>
  );
}
