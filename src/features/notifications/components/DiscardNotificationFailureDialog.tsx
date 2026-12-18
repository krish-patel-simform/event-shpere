"use client";

import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";

/**
 * Discard: a confirmation that says what it does. The delivery is removed from the dead letter
 * queue and is never tried again. The notification stays in the person's inbox. `open` = shown.
 */
export function DiscardNotificationFailureDialog({
  open,
  onClose,
  onConfirm,
  isPending,
  error,
  channelLabel,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** The request is running: the confirm button shows it and cannot be pressed twice. */
  isPending: boolean;
  /** Why the last attempt failed; the dialog stays open to try again. */
  error: string | undefined;
  /** "Push" or "In-app": which delivery is given up. */
  channelLabel: string;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Discard this delivery?">
      <DialogBody>
        {error && (
          <Alert tone="error" title="We couldn't discard this delivery">
            {error}
          </Alert>
        )}
        <p>
          The {channelLabel.toLowerCase()} delivery is removed from the queue
          and will not be tried again.
        </p>
        <p className="text-muted">
          The notification stays in the person&apos;s notification center. This
          cannot be undone.
        </p>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} isPending={isPending}>
          {isPending ? "Discarding…" : "Discard delivery"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
