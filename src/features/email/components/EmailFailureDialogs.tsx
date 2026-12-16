"use client";

import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";

/**
 * Discard: a confirmation that says what it does. The email is removed from the queue and is
 * never sent. `open` = shown.
 */
export function DiscardEmailFailureDialog({
  open,
  onClose,
  onConfirm,
  isPending,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** The request is running: the confirm button shows it and cannot be pressed twice. */
  isPending: boolean;
  /** Why the last attempt failed; the dialog stays open to try again. */
  error: string | undefined;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Discard this email?">
      <DialogBody>
        {error && (
          <Alert tone="error" title="We couldn't discard this email">
            {error}
          </Alert>
        )}
        <p>
          It is removed from the queue and will never be sent. The person is not
          told.
        </p>
        <p className="text-muted">
          This cannot be undone. If they still need the email, send a new invite
          instead.
        </p>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} isPending={isPending}>
          {isPending ? "Discarding…" : "Discard email"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
