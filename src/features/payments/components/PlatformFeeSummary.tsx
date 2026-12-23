import { Alert, Kpi } from "@/src/core/ui";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import { formatFeeDay, formatFeeStart } from "../utils/platform-fee-display";
import { formatMoney } from "../utils/platform-fee-money";

/**
 * The banner and the two figures at the top: the fee in force and the next change. The API says
 * both (they come with every page of the history). What the fee earned lives on the Platform
 * revenue pages.
 */
export function PlatformFeeSummary({
  current,
  next,
}: {
  current: PlatformFeeDto | null;
  /** The scheduled change that starts first (the server says which), or null. */
  next: PlatformFeeDto | null;
}) {
  return (
    <div className="space-y-4">
      {current === null ? (
        <Alert
          tone="warning"
          title="No platform fee is set, so payments are blocked"
        >
          Attendees cannot pay for paid events until a fee exists. Set $0 if you
          do not want to charge one.
        </Alert>
      ) : (
        next && (
          <Alert
            tone="info"
            title={`Fee change scheduled: ${formatMoney(next.feeAmount)} from ${formatFeeStart(next.effectiveFrom)}`}
          >
            Tickets paid for before then keep {formatMoney(current.feeAmount)}.
            Payments already pending keep the fee they were created with.
          </Alert>
        )
      )}

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        <Kpi
          label="Current fee"
          value={current ? formatMoney(current.feeAmount) : "Not set"}
          note={
            current
              ? `per event ticket · since ${formatFeeDay(current.effectiveFrom)}`
              : "Set one below to turn payments on"
          }
        />
        <Kpi
          label="Next change"
          value={next ? formatMoney(next.feeAmount) : "—"}
          note={
            next
              ? `from ${formatFeeStart(next.effectiveFrom)} · scheduled`
              : "No change scheduled"
          }
        />
      </div>
    </div>
  );
}
