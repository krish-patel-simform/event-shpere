"use client";

import { useGetMyReceipt } from "../hooks/useGetMyReceipt";
import { PaymentReceiptView } from "./PaymentReceiptView";

/**
 * The routed receipt page: it reads one receipt from our API by the id in the address. The API
 * answers 404 for someone else's receipt, an unknown id, a payment that never succeeded and a
 * refund still on its way alike, and all of them show "We can't find this receipt".
 */
export function PaymentReceiptScreen({ id }: { id: string }) {
  const receipt = useGetMyReceipt(id);

  const state = receipt.isPending
    ? "loading"
    : receipt.isError
      ? receipt.error.status === 404
        ? "not_found"
        : "error"
      : "ready";

  return (
    <PaymentReceiptView
      state={state}
      receipt={receipt.data ?? null}
      onRetry={() => void receipt.refetch()}
      onRefresh={() => void receipt.refetch()}
      isRefreshing={receipt.isFetching}
    />
  );
}
