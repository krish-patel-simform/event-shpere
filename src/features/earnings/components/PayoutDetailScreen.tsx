"use client";

import { useState } from "react";
import { useGetEarningsPayout } from "../hooks/useGetEarningsPayout";
import type { PayoutDetail } from "../types/earnings";
import { PayoutDetailView } from "./PayoutDetailView";

/**
 * The routed payout page. LIVE from Stripe through our server (`useGetEarningsPayout`): the
 * payout is asked for by the id in the address, as the signed-in organizer's own account(s). An id
 * that is not theirs, or does not exist, is the same 404 and shows "We can't find this payout".
 * The payments and refunds INSIDE the payout are still Static (they need the payout webhook and the
 * balance transactions of the payout, a later step), so that card says so instead of listing
 * sample lines under a real payout.
 */
export function PayoutDetailScreen({ payoutId }: { payoutId: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const live = useGetEarningsPayout(payoutId);

  const detail: PayoutDetail | null = live.data
    ? {
        payout: live.data.payout,
        createdAt: live.data.createdAt,
        // Stripe has no "sent to the bank" moment of its own.
        sentToBankAt: null,
        lines: null,
      }
    : null;

  const state = live.isPending
    ? "loading"
    : live.isError
      ? live.error.status === 404
        ? "not_found"
        : "error"
      : "ready";

  return (
    <PayoutDetailView
      state={state}
      detail={detail}
      source="live"
      page={page}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
      onRetry={() => void live.refetch()}
    />
  );
}
