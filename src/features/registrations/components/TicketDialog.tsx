"use client";

import { Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import { TicketPass } from "./TicketPass";

/**
 * "Your ticket": the ticket code to show at the entrance, big, with a QR of the same code and a
 * copy button (all of it is `TicketPass`, which the page of a single ticket shows too).
 */
export function TicketDialog({
  open,
  onClose,
  eventTitle,
  ticketCode,
}: {
  open: boolean;
  onClose: () => void;
  eventTitle: string;
  ticketCode: string;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Your ticket">
      <DialogBody className="text-center">
        <p className="text-sm text-muted">{eventTitle}</p>
        <TicketPass ticketCode={ticketCode} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
