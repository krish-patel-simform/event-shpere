"use client";

import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import { useCancelScheduledPlatformFee } from "../hooks/useCancelScheduledPlatformFee";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import { formatFeeStart } from "../utils/platform-fee-display";
import { formatRupees } from "../utils/platform-fee-money";

/**
 * Asks before a scheduled fee change is cancelled. Only a change that has not started can go:
 * once it has, the server answers 409 and the dialog says to set a new fee instead.
 */
export function CancelScheduledFeeDialog({
  fee,
  currentFee,
  onClose,
}: {
  /** The scheduled change to cancel; null = closed. */
  fee: PlatformFeeDto | null;
  /** The fee in force now, to say what stays. */
  currentFee: PlatformFeeDto | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={fee !== null}
      onClose={onClose}
      title="Cancel the scheduled change?"
    >
      {/* Mounted only while open: the request state starts fresh every time. */}
      {fee && (
        <CancelBody fee={fee} currentFee={currentFee} onClose={onClose} />
      )}
    </Dialog>
  );
}

function CancelBody({
  fee,
  currentFee,
  onClose,
}: {
  fee: PlatformFeeDto;
  currentFee: PlatformFeeDto | null;
  onClose: () => void;
}) {
  const cancel = useCancelScheduledPlatformFee(fee.id);
  const alreadyStarted = cancel.error?.code === "FEE_ALREADY_EFFECTIVE";

  return (
    <>
      <DialogBody>
        <div className="space-y-3">
          {cancel.isError && (
            <Alert
              tone={alreadyStarted ? "warning" : "error"}
              title={
                alreadyStarted
                  ? "This change has already taken effect"
                  : "We couldn't cancel this change"
              }
            >
              {alreadyStarted
                ? "A fee that has started stays in the history and cannot be cancelled. Set a new fee instead."
                : cancel.error.message}
            </Alert>
          )}
          <p>
            The change to <b>{formatRupees(fee.feeAmount)}</b> on{" "}
            {formatFeeStart(fee.effectiveFrom)} will not happen.{" "}
            {currentFee
              ? `The fee stays ${formatRupees(currentFee.feeAmount)}.`
              : "No fee will be in force."}
          </p>
          <p className="text-sm text-muted">
            Only changes that have not taken effect can be cancelled. Past rows
            are never removed.
          </p>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {cancel.isError ? "Close" : "Keep change"}
        </Button>
        {!alreadyStarted && (
          <Button
            variant="danger"
            isPending={cancel.isPending}
            onClick={() => cancel.mutate(undefined, { onSuccess: onClose })}
          >
            {cancel.isPending ? "Cancelling…" : "Cancel change"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
