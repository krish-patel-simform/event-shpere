"use client";

import { useState } from "react";
import { Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Masked Stripe account id shown in the text. */
  accountId: string;
  /** Called when the organizer confirms. Not wired yet, so the container leaves it out. */
  onConfirm?: () => void;
  isPending?: boolean;
  /** Switches the confirm button off (no API behind it yet). */
  confirmDisabled?: boolean;
};

/**
 * Asks the organizer to confirm before the Stripe account is disconnected. The consequences are
 * spelled out and a checkbox must be ticked, because the next connect creates a NEW Stripe account.
 */
export function DisconnectPayoutDialog({
  open,
  onClose,
  accountId,
  onConfirm,
  isPending = false,
  confirmDisabled = false,
}: Props) {
  const [understood, setUnderstood] = useState(false);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Disconnect your Stripe account?"
    >
      <DialogBody>
        <p>
          EventSphere will stop using <strong>{accountId}</strong>. Your Stripe
          account itself stays on Stripe and is not deleted.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>Paid events stop taking new payments.</li>
          <li>
            Tickets already sold stay valid. Paid attendees keep their
            registration.
          </li>
          <li>You cannot publish a new paid event until you connect again.</li>
          <li>
            You can connect the same Stripe account again at any time, without
            entering your details again. Connect it before you cancel an event
            with paid tickets, so refunds can be paid back.
          </li>
        </ul>
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
            className="mt-0.5 size-4"
          />
          I understand and want to disconnect.
        </label>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={isPending}>
          Keep connected
        </Button>
        <Button
          variant="danger"
          isPending={isPending}
          disabled={!understood || confirmDisabled}
          onClick={onConfirm}
        >
          Disconnect Stripe
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
