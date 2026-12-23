"use client";

import { useLayoutEffect, useState } from "react";
import { useLastDefined } from "@/src/core/hooks/use-last-defined";
import { Alert, Button, pageCountOf } from "@/src/core/ui";
import { useGetPlatformFeeList } from "../hooks/useGetPlatformFeeList";
import {
  PLATFORM_FEE_PAGE_SIZES,
  type PlatformFeeDto,
} from "../schemas/platform-fee.schemas";
import { CancelScheduledFeeDialog } from "./CancelScheduledFeeDialog";
import { ChangeFeeForm } from "./ChangeFeeForm";
import { FeeHistoryTable } from "./FeeHistoryTable";
import { FeeHowItWorks } from "./FeeHowItWorks";
import { PlatformFeeSummary } from "./PlatformFeeSummary";

/**
 * The admin's Platform fee page (GET /api/admin/platform-fee): the fee in force, the next
 * scheduled change, a form to set a new fee, and the history, one page at a time. The server pages
 * the history; its answer also carries the fee in force and the next change (in its meta), so
 * those figures and the form stay put while another page of the history loads. It owns the
 * loading and the error state; the form and the table hold their own actions.
 */
export function AdminPlatformFee() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PLATFORM_FEE_PAGE_SIZES[0]);
  const list = useGetPlatformFeeList({ page, pageSize });
  const [cancelling, setCancelling] = useState<PlatformFeeDto | null>(null);

  // The fee in force, the next change and the total come with the list's own answer. While
  // another page loads they stay as they were (never the rows: those must not outlive their page).
  const around = useLastDefined(list.data?.meta);

  // After cancelling the only row of the last page that page no longer exists: the server answers
  // it empty (with the total). Go to the real last page. Adjusted while rendering, not in an
  // effect, so no empty page is ever painted.
  if (
    list.data &&
    list.data.items.length === 0 &&
    list.data.meta.total > 0 &&
    page > 1
  ) {
    setPage(pageCountOf(list.data.meta.total, pageSize));
  }

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so an open dialog or
  // a later page would still be there when the admin comes back. Reset them as the page is hidden.
  useLayoutEffect(
    () => () => {
      setCancelling(null);
      setPage(1);
    },
    [],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Platform fee</h1>
        <p className="max-w-2xl text-muted">
          The amount EventSphere adds on top of every paid event ticket.
          Attendees pay it. Organizers receive the full price they set.
        </p>
      </header>

      {around === undefined && list.isPending ? (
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
      ) : around === undefined ? (
        <Alert tone="error" title="We couldn't load the platform fee">
          {list.error?.message}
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
          <PlatformFeeSummary current={around.current} next={around.next} />
          <div className="flex flex-wrap items-start gap-5">
            <div id="change-fee" className="min-w-0 flex-[2_1_34rem]">
              <ChangeFeeForm current={around.current} />
            </div>
            <div className="min-w-0 flex-[1_1_20rem]">
              <FeeHowItWorks />
            </div>
          </div>
          <FeeHistoryTable
            rows={list.data?.items}
            error={list.isError ? list.error : null}
            onRetry={() => void list.refetch()}
            total={around.total}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            onCancel={setCancelling}
          />
        </>
      )}

      <CancelScheduledFeeDialog
        fee={cancelling}
        currentFee={around?.current ?? null}
        onClose={() => setCancelling(null)}
      />
    </div>
  );
}
