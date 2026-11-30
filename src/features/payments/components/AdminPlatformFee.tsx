"use client";

import { useLayoutEffect, useState } from "react";
import { Alert, Button } from "@/src/core/ui";
import { useGetPlatformFeeList } from "../hooks/useGetPlatformFeeList";
import type { PlatformFeeDto } from "../schemas/platform-fee.schemas";
import { CancelScheduledFeeDialog } from "./CancelScheduledFeeDialog";
import { ChangeFeeForm } from "./ChangeFeeForm";
import { FeeHistoryTable } from "./FeeHistoryTable";
import { FeeHowItWorks } from "./FeeHowItWorks";
import { PlatformFeeSummary } from "./PlatformFeeSummary";

/**
 * The admin's Platform fee page (GET /api/admin/platform-fee): the fee in force, the next
 * scheduled change, a form to set a new fee, and the whole history. It owns the loading and the
 * error state; the form and the table hold their own actions.
 */
export function AdminPlatformFee() {
  const list = useGetPlatformFeeList();
  const [cancelling, setCancelling] = useState<PlatformFeeDto | null>(null);

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so an open dialog
  // would still be open when the admin comes back. Close it as the page is hidden.
  useLayoutEffect(() => () => setCancelling(null), []);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Platform fee</h1>
        <p className="max-w-2xl text-muted">
          The amount EventSphere adds on top of every paid event ticket.
          Attendees pay it. Organizers receive the full price they set.
        </p>
      </header>

      {list.isPending ? (
        <div
          role="status"
          aria-label="Loading the platform fee"
          className="animate-pulse space-y-4 motion-reduce:animate-none"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-24 rounded-lg bg-surface-subtle" />
            <div className="h-24 rounded-lg bg-surface-subtle" />
            <div className="h-24 rounded-lg bg-surface-subtle" />
          </div>
          <div className="h-80 rounded-lg bg-surface-subtle" />
          <div className="h-48 rounded-lg bg-surface-subtle" />
        </div>
      ) : list.isError ? (
        <Alert tone="error" title="We couldn't load the platform fee">
          {list.error.message}
          <Button
            variant="secondary"
            onClick={() => void list.refetch()}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          <PlatformFeeSummary
            current={list.data.current}
            history={list.data.history}
          />
          <div className="flex flex-wrap items-start gap-5">
            <div id="change-fee" className="min-w-0 flex-[2_1_34rem]">
              <ChangeFeeForm current={list.data.current} />
            </div>
            <div className="min-w-0 flex-[1_1_20rem]">
              <FeeHowItWorks />
            </div>
          </div>
          <FeeHistoryTable
            history={list.data.history}
            onCancel={setCancelling}
          />
        </>
      )}

      <CancelScheduledFeeDialog
        fee={cancelling}
        currentFee={list.data?.current ?? null}
        onClose={() => setCancelling(null)}
      />
    </div>
  );
}
