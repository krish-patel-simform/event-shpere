"use client";

import { useState } from "react";
import { Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import type { PollClosing, PollDto } from "../schemas/poll.schemas";
import {
  NO_AUTO_CLOSE,
  resolveAutoClose,
  type AutoCloseValue,
} from "../utils/auto-close";
import { AutoCloseField } from "./AutoCloseField";

type OpenPollDialogProps = {
  poll: Pick<PollDto, "question">;
  timeZone: string;
  isPending?: boolean;
  /** `closing` is how the poll closes by itself (a length, or a typed time), or null. */
  onConfirm: (closing: PollClosing | null) => void;
  onClose: () => void;
};

/**
 * Opens a draft from its page, with the same "Close automatically" choice as "Open now" in the
 * editor. Mount it only while it is shown (the parent renders it conditionally), so the choice
 * starts at "Never" every time.
 */
export function OpenPollDialog({
  poll,
  timeZone,
  isPending = false,
  onConfirm,
  onClose,
}: OpenPollDialogProps) {
  const [autoClose, setAutoClose] = useState<AutoCloseValue>(NO_AUTO_CLOSE);
  const [error, setError] = useState<string | null>(null);

  const confirm = () => {
    // Checked against the clock now: a time that was fine when typed may have passed.
    const resolved = resolveAutoClose(autoClose, timeZone);
    if (resolved.error) {
      setError(resolved.error);
      return;
    }
    onConfirm(resolved.closing);
  };

  return (
    <Dialog open onClose={onClose} title="Open this poll?">
      <DialogBody>
        <p>
          <strong>{poll.question}</strong>
        </p>
        <p className="mb-4 text-muted">
          Attendees can vote as soon as it is open.
        </p>
        <AutoCloseField
          value={autoClose}
          timeZone={timeZone}
          error={error}
          disabled={isPending}
          onChange={(next) => {
            setAutoClose(next);
            setError(null);
          }}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" disabled={isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button isPending={isPending} onClick={confirm}>
          Open poll
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
