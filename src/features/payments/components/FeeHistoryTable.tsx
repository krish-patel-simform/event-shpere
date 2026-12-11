import { Badge, Card, cn } from "@/src/core/ui";
import {
  RESPONSIVE_CELL,
  RESPONSIVE_ROW,
  RESPONSIVE_TABLE,
  RESPONSIVE_TBODY,
  RESPONSIVE_THEAD,
} from "@/src/core/ui/responsive-table";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import {
  formatFeeRecorded,
  formatFeeStart,
  STATUS_BADGE,
} from "../utils/platform-fee-display";
import { formatMoney } from "../utils/platform-fee-money";

const TH = "px-4 py-2.5 font-semibold";

/**
 * Every fee the admin ever set, newest first, with its status. A change that has not started can
 * be cancelled from its row; a started one stays for good (payments point at it).
 */
export function FeeHistoryTable({
  history,
  onCancel,
}: {
  history: readonly PlatformFeeDto[];
  onCancel: (fee: PlatformFeeDto) => void;
}) {
  return (
    <div id="fee-history">
      <Card
        title="Fee history"
        description="Every change is kept, so old payments still show the fee they were charged."
        flush
      >
        {history.length === 0 ? (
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
                {history.map((fee) => {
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm text-muted">
          <span>
            The current fee is the newest row whose effective date has passed.
          </span>
          <span>
            {history.length} {history.length === 1 ? "change" : "changes"}
          </span>
        </div>
      </Card>
    </div>
  );
}
