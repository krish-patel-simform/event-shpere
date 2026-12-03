"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentHistoryApiService } from "../api/payment-history-api.service";
import type { ReceiptDto } from "../schemas/receipt.schemas";
import { paymentHistoryQueryKeys } from "./payment-history-cache";

/**
 * Gets one receipt of the signed-in buyer from OUR server. A 404 (`error.status`) means there is no
 * such receipt for this person (someone else's, unknown, or nothing was charged). `isPending` until
 * it arrives. It uses the app's default freshness (60 s) and cache time, so going back to a receipt
 * you just saw makes no new request. A refund can land on a payment at any moment, so the page has
 * a Refresh button (`refetch`; `isFetching` says it is running) to read it now.
 */
export function useGetMyReceipt(id: string) {
  return useQuery<ReceiptDto, ApiError>({
    queryKey: paymentHistoryQueryKeys.receipt(id),
    queryFn: () => paymentHistoryApiService.getMyReceipt(id),
    retry: false,
  });
}
