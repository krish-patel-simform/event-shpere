"use client";

import { useLayoutEffect, useState } from "react";
import { Button } from "@/src/core/ui";
import { useHasPermission } from "@/src/features/auth";
import { PayoutScheduleDialog } from "@/src/features/earnings";
import type { RevenueBalanceDto } from "../schemas/revenue-payouts.schemas";
import { useUpdateRevenuePayoutSchedule } from "../hooks/useUpdateRevenuePayoutSchedule";

/**
 * The admin's "Change interval" button and its dialog, for how often Stripe pays the PLATFORM's own
 * balance (the platform fees) to the platform bank. It shows only for an admin who may manage it
 * and only when Stripe answered. The server checks the permission again: hiding the button is only
 * a courtesy. It reads the schedule from the balance read the page already made (handed in as
 * `balance`, so it adds no second read), and a successful save writes Stripe's answer back into
 * that same read.
 */
export function ChangeRevenuePayoutScheduleButton({
  balance,
}: {
  /** The balance read the screen already made (undefined while it is loading or failed). */
  balance: RevenueBalanceDto | undefined;
}) {
  const canManage = useHasPermission("PLATFORM_PAYOUT_SCHEDULE_MANAGE");
  const update = useUpdateRevenuePayoutSchedule();
  const [open, setOpen] = useState(false);

  // Leaving the page hides it (React <Activity>) instead of unmounting it: close the dialog and
  // forget the last error, so it is not still open when the admin comes back.
  useLayoutEffect(
    () => () => {
      setOpen(false);
      update.reset();
    },
    // `update.reset` is stable; this must run only when the page is hidden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!canManage || balance?.stripe !== "ok") return null;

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
        title="Change the platform payout interval"
        intro="Choose how often Stripe sends the platform's available balance (the platform fees) to the platform bank. Organizers' payouts are not affected."
        current={balance.schedule}
        currentLabel={balance.scheduleLabel}
        isPending={update.isPending}
        errorMessage={update.error?.message ?? null}
        onSave={(body) =>
          update.mutate(body, { onSuccess: () => setOpen(false) })
        }
      />
    </>
  );
}
