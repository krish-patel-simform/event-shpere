"use client";

import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import type {
  CreatePlatformFeeBody,
  PlatformFeeDto,
} from "../schemas/platform-fee.schemas";
import { FEE_ZONE_LABEL, formatFeeStart } from "../utils/platform-fee-display";
import { formatRupees } from "../utils/platform-fee-money";

/**
 * The last look before a fee is saved: the old fee, the new fee and when it starts. Setting the
 * fee to ₹0 gets its own warning, because EventSphere then earns nothing on a ticket and still
 * pays Stripe's processing fee. `change` is the validated request; null = closed.
 */
export function ConfirmFeeChangeDialog({
  change,
  current,
  isPending,
  onConfirm,
  onClose,
}: {
  change: CreatePlatformFeeBody | null;
  current: PlatformFeeDto | null;
  isPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const isOff = change?.feeAmount === 0;
  const isScheduled = change?.effectiveFrom !== undefined;
  const title = isOff
    ? "Switch the platform fee off?"
    : isScheduled
      ? "Schedule this fee change?"
      : "Change the fee now?";
  const confirmLabel = isOff
    ? "Switch fee off"
    : isScheduled
      ? "Schedule change"
      : "Change fee";
  const pendingLabel = "Saving…";

  return (
    <Dialog open={change !== null} onClose={onClose} title={title}>
      {change && (
        <>
          <DialogBody>
            <div className="space-y-3">
              {isOff && (
                <Alert
                  tone="warning"
                  title="EventSphere will earn nothing on new tickets"
                >
                  Stripe&apos;s processing fee still comes out of
                  EventSphere&apos;s share, so every paid ticket will cost you
                  money.
                </Alert>
              )}
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Current fee</dt>
                  <dd className="font-semibold">
                    {current ? formatRupees(current.feeAmount) : "Not set"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">New fee</dt>
                  <dd className="font-semibold">
                    {formatRupees(change.feeAmount)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Effective from</dt>
                  <dd className="font-semibold">
                    {change.effectiveFrom
                      ? `${formatFeeStart(change.effectiveFrom)} ${FEE_ZONE_LABEL}`
                      : "Right away"}
                  </dd>
                </div>
              </dl>
              <p className="text-sm text-muted">
                {isScheduled
                  ? `Tickets paid for before then keep ${current ? formatRupees(current.feeAmount) : "their fee"}. Pending payments are not changed. You can cancel the change until it takes effect.`
                  : "Applies to payments created from now on. Pending and earlier payments are not changed."}
              </p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={isPending}>
              Back
            </Button>
            <Button
              variant={isOff ? "danger" : "primary"}
              isPending={isPending}
              onClick={onConfirm}
            >
              {isPending ? pendingLabel : confirmLabel}
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
}
