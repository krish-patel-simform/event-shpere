"use client";

import { Button, Dialog, DialogBody, DialogFooter } from "@/src/core/ui";
import type { AgendaSession } from "../types/agenda.types";
import { formatRange } from "../utils/agenda-time";

/**
 * Asked before adding a session that overlaps one already in the agenda. Both can be kept: they
 * become a clash and the person picks the first choice.
 */
export function OverlapDialog({
  session,
  overlapped,
  onCancel,
  onConfirm,
}: {
  /** The session about to be added; null while the dialog is closed. */
  session: AgendaSession | null;
  /** The sessions of the agenda it overlaps. */
  overlapped: readonly AgendaSession[];
  onCancel: () => void;
  onConfirm: (session: AgendaSession) => void;
}) {
  return (
    <Dialog
      open={session !== null}
      onClose={onCancel}
      title="This session overlaps another"
    >
      {session && (
        <>
          <DialogBody>
            <p>
              <strong>{session.title}</strong> (
              {formatRange(session.startsAt, session.endsAt)}) overlaps{" "}
              {overlapped.map((other, index) => (
                <span key={other.id}>
                  {index > 0 && " and "}
                  <strong>{other.title}</strong> (
                  {formatRange(other.startsAt, other.endsAt)})
                </span>
              ))}
              .
            </p>
            <p className="text-muted">
              You can add both. They will be shown as a clash and you choose
              which one is your first choice.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={() => onConfirm(session)}>Add anyway</Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
}
