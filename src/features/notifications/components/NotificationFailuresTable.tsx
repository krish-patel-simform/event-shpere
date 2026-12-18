import { RotateCw } from "lucide-react";
import { formatDate } from "@/src/core/format/format-date";
import { Badge, Button, cn, TablePagination } from "@/src/core/ui";
import {
  RESPONSIVE_CELL,
  RESPONSIVE_ROW,
  RESPONSIVE_TABLE,
  RESPONSIVE_TBODY,
  RESPONSIVE_THEAD,
} from "@/src/core/ui/responsive-table";
import type {
  NotificationDeadLetterDto,
  NotificationDeadLetterParam,
} from "../schemas/notification-dead-letter.schema";
import {
  failureChannelLabel,
  failureReason,
  failureTypeLabel,
} from "../utils/notification-failure-display";

const TH = "px-4 py-2.5 font-semibold";

type NotificationFailuresTableProps = {
  failures: readonly NotificationDeadLetterDto[];
  /** Failed notifications in the whole queue (or in the chosen channel). */
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** The one being retried right now (its button shows it), if any. */
  retrying: NotificationDeadLetterParam | undefined;
  onRetry: (failure: NotificationDeadLetterDto) => void;
  onDiscard: (failure: NotificationDeadLetterDto) => void;
};

/**
 * The failed notifications: one compact row each, newest first. A row shows what failed (the
 * type and the id, never the text), on which channel, why and how often, with Retry and Discard.
 */
export function NotificationFailuresTable({
  failures,
  total,
  page,
  pageSize,
  onPageChange,
  retrying,
  onRetry,
  onDiscard,
}: NotificationFailuresTableProps) {
  return (
    <>
      {/* A table from `md` up; on phones each row is a card (see responsive-table.ts). */}
      <div className="md:overflow-x-auto">
        <table className={RESPONSIVE_TABLE}>
          <thead className={RESPONSIVE_THEAD}>
            <tr>
              <th scope="col" className={TH}>
                Notification
              </th>
              <th scope="col" className={TH}>
                Channel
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
              <th scope="col" className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className={RESPONSIVE_TBODY}>
            {failures.map((failure) => {
              const reason = failureReason(failure.errorCode);
              const isRetrying =
                retrying?.channel === failure.channel &&
                retrying.notificationId === failure.notificationId;
              return (
                <tr
                  key={`${failure.channel}-${failure.notificationId}`}
                  className={cn(RESPONSIVE_ROW, "align-middle")}
                >
                  <td className={RESPONSIVE_CELL}>
                    <p className="font-semibold">
                      {failureTypeLabel(failure.type)}
                    </p>
                    <p className="break-all text-xs text-muted">
                      {failure.notificationId}
                    </p>
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Channel">
                    <Badge tone="neutral">
                      {failureChannelLabel(failure.channel)}
                    </Badge>
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Reason">
                    <p className="break-words">{reason.label}</p>
                    <p className="text-xs text-muted">{reason.hint}</p>
                  </td>
                  <td className={RESPONSIVE_CELL} data-label="Attempts">
                    <Badge tone={failure.attempts > 1 ? "danger" : "warning"}>
                      {failure.attempts}
                    </Badge>
                  </td>
                  <td
                    className={cn(RESPONSIVE_CELL, "md:whitespace-nowrap")}
                    data-label="Last failed"
                  >
                    {formatDate(failure.failedAt, "long")}
                    <p className="text-xs text-muted">
                      Removed on {formatDate(failure.expiresAt, "long")}
                    </p>
                  </td>
                  <td className={RESPONSIVE_CELL}>
                    <div className="flex flex-wrap gap-2 md:justify-end">
                      <Button
                        variant="secondary"
                        onClick={() => onRetry(failure)}
                        isPending={isRetrying}
                        disabled={retrying !== undefined && !isRetrying}
                        aria-label={`Retry ${failureTypeLabel(failure.type)} ${failureChannelLabel(failure.channel)} ${failure.notificationId}`}
                      >
                        {!isRetrying && (
                          <RotateCw aria-hidden="true" className="size-4" />
                        )}
                        {isRetrying ? "Retrying…" : "Retry"}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => onDiscard(failure)}
                        disabled={retrying !== undefined}
                        aria-label={`Discard ${failureTypeLabel(failure.type)} ${failureChannelLabel(failure.channel)} ${failure.notificationId}`}
                      >
                        Discard
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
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
