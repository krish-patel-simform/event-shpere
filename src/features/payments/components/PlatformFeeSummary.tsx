import { Alert, Kpi, SourceBadge } from "@/src/core/ui";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import {
  findNextChange,
  formatFeeDay,
  formatFeeStart,
} from "../utils/platform-fee-display";
import { formatRupees } from "../utils/platform-fee-money";

/**
 * The banner and the three figures at the top: the fee in force, the next change, and what the fee
 * earned. Everything but the last figure is worked out from the history the API answers.
 */
export function PlatformFeeSummary({
  current,
  history,
}: {
  current: PlatformFeeDto | null;
  history: readonly PlatformFeeDto[];
}) {
  const next = findNextChange(history);

  return (
    <div className="space-y-4">
      {current === null ? (
        <Alert
          tone="warning"
          title="No platform fee is set, so payments are blocked"
        >
          Attendees cannot pay for paid events until a fee exists. Set ₹0 if you
          do not want to charge one.
        </Alert>
      ) : (
        next && (
          <Alert
            tone="info"
            title={`Fee change scheduled: ${formatRupees(next.feeAmount)} from ${formatFeeStart(next.effectiveFrom)}`}
          >
            Tickets paid for before then keep {formatRupees(current.feeAmount)}.
            Payments already pending keep the fee they were created with.
          </Alert>
        )
      )}

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <Kpi
          label="Current fee"
          value={current ? formatRupees(current.feeAmount) : "Not set"}
          note={
            current
              ? `per event ticket · since ${formatFeeDay(current.effectiveFrom)}`
              : "Set one below to turn payments on"
          }
        />
        <Kpi
          label="Next change"
          value={next ? formatRupees(next.feeAmount) : "—"}
          note={
            next
              ? `from ${formatFeeStart(next.effectiveFrom)} · scheduled`
              : "No change scheduled"
          }
        />
        {/* No API behind this figure yet (it needs the payments report), so it stays as sample data. */}
        <Kpi
          label="Fees collected this month"
          value="₹6,400"
          note="from 128 paid tickets · before Stripe's fee"
          badge={<SourceBadge source="static" />}
        />
      </div>
    </div>
  );
}
