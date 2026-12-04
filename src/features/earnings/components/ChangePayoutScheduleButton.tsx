"use client";

import { useLayoutEffect, useState } from "react";
import { Button } from "@/src/core/ui";
import { useHasPermission } from "@/src/features/auth";
import type { EarningsBalanceDto } from "../schemas/earnings-balance.schemas";
import { useUpdateEarningsPayoutSchedule } from "../hooks/useUpdateEarningsPayoutSchedule";
import { PayoutScheduleDialog } from "./PayoutScheduleDialog";

/**
 * The organizer's "Change interval" button and its dialog. It shows only when the organizer may
 * manage their payout account AND the account is active AND Stripe answered (a change needs a live
 * account to change); otherwise the tile simply has no button. The server checks all of that again:
 * hiding the button is only a courtesy. It reads the schedule from the balance read the page
 * already made (handed in as `balance`, so it adds no second read), and a successful save writes
 * Stripe's answer back into that same read.
 */
export function ChangePayoutScheduleButton({
  balance,
}: {
  /** The balance read the screen already made (undefined while it is loading or failed). */
  balance: EarningsBalanceDto | undefined;
}) {
  const canManage = useHasPermission("PAYOUT_ACCOUNT_MANAGE_OWN");
  const update = useUpdateEarningsPayoutSchedule();
  const [open, setOpen] = useState(false);

  // Leaving the page hides it (React <Activity>) instead of unmounting it: close the dialog and
  // forget the last error, so it is not still open when the organizer comes back.
  useLayoutEffect(
    () => () => {
      setOpen(false);
      update.reset();
    },
    // `update.reset` is stable; this must run only when the page is hidden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const account = balance?.account;
  if (!canManage || balance?.stripe !== "ok" || account?.state !== "active")
    return null;

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          update.reset();
          setOpen(true);
        }}
      >
        Change interval
      </Button>
      <PayoutScheduleDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Change your payout interval"
        intro="Choose how often Stripe sends your available money to your bank."
        current={account.schedule}
        currentLabel={account.scheduleLabel}
        isPending={update.isPending}
        errorMessage={update.error?.message ?? null}
        onSave={(body) =>
          update.mutate(body, { onSuccess: () => setOpen(false) })
        }
      />
    </>
  );
}
