"use client";

import { Alert, Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import type { SavedCardDto } from "../schemas/payment-method.schema";
import { cardBrandName } from "../utils/saved-card";

type Props = {
  /** The card to remove; null keeps the dialog closed. */
  card: SavedCardDto | null;
  onClose: () => void;
  onConfirm: (card: SavedCardDto) => void;
  isPending: boolean;
  /** Message of a failed removal, shown inside the dialog. */
  errorMessage?: string;
};

/** Asks before a saved card is removed. Nothing else changes: past payments are untouched. */
export function RemoveCardDialog({
  card,
  onClose,
  onConfirm,
  isPending,
  errorMessage,
}: Props) {
  return (
    <Dialog
      open={card !== null}
      onClose={onClose}
      title={
        card
          ? `Remove ${cardBrandName(card.brand)} ending ${card.last4}?`
          : "Remove this card?"
      }
    >
      {card && (
        <>
          <DialogBody>
            <p>
              This card will be removed from your account. Payments you already
              made are not affected.
            </p>
            {errorMessage && <Alert tone="error">{errorMessage}</Alert>}
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={isPending}>
              Keep card
            </Button>
            <Button
              variant="danger"
              isPending={isPending}
              onClick={() => onConfirm(card)}
            >
              Remove card
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
}
