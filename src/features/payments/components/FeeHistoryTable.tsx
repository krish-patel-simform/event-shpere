import { Badge, Card } from "@/src/core/ui";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import {
  formatFeeRecorded,
  formatFeeStart,
  STATUS_BADGE,
} from "../utils/platform-fee-display";
import { formatRupees } from "../utils/platform-fee-money";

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
          // Wide table: it scrolls inside the card on phones, not the whole page.
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-muted">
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
              <tbody>
                {history.map((fee) => {
                  const badge = STATUS_BADGE[fee.status];
                  return (
                    <tr key={fee.id} className="border-t border-line">
                      <td className="px-4 py-3 font-semibold">
                        {formatRupees(fee.feeAmount, { fixed: true })}
                      </td>
                      <td className="px-4 py-3">
                        {formatFeeStart(fee.effectiveFrom)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className="px-4 py-3">{fee.createdByName ?? "—"}</td>
                      <td className="px-4 py-3 text-muted">
                        {formatFeeRecorded(fee.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {fee.status === "scheduled" && (
                          <button
                            type="button"
                            onClick={() => onCancel(fee)}
                            className="text-sm font-semibold text-danger hover:underline"
                          >
                            Cancel change
                            <span className="sr-only">
                              {" "}
                              to {formatRupees(fee.feeAmount)} from{" "}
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
