"use client";

import { useState } from "react";
import { Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Masked id of the account that will be closed. */
  accountId: string;
  onConfirm?: () => void;
  isPending?: boolean;
  /** Switches the confirm button off (no API behind it yet). */
  confirmDisabled?: boolean;
};

/**
 * Confirms replacing the Stripe account. Unlike a disconnect this cannot be undone: the old
 * account is closed on Stripe, so the dialog says so and asks for a tick.
 */
export function ReplacePayoutDialog({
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
      title="Use a different Stripe account?"
    >
      <DialogBody>
        <p>
          <strong>{accountId}</strong> will be <strong>closed for good</strong>{" "}
          and you will set up a new Stripe account instead. This cannot be
          undone.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>
            Paid events stop taking payments until the new account is ready.
          </li>
          <li>Tickets already sold stay valid.</li>
          <li>
            Your payment history is kept. The old account is not deleted from
            our records.
          </li>
          <li>
            You will enter your identity and bank details again on Stripe. If
            you only want to pause payments, disconnect instead.
          </li>
        </ul>
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
            className="mt-0.5 size-4"
          />
          I understand the old account will be closed for good.
        </label>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={isPending}>
          Keep my account
        </Button>
        <Button
          variant="danger"
          isPending={isPending}
          disabled={!understood || confirmDisabled}
          onClick={onConfirm}
        >
          Close it and set up a new one
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
