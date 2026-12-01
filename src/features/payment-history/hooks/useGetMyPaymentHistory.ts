"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentHistoryApiService } from "../api/payment-history-api.service";
import type {
  PaymentHistoryLineDto,
  PaymentHistoryMeta,
  PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";
import { paymentHistoryQueryKeys } from "./payment-history-cache";

/**
 * Gets one page of the signed-in buyer's payments and refunds from OUR server, with the
 * last-12-months figures and the payments still waiting. `isPending` until it arrives, so the page
 * shows its skeleton.
 *
 * A new filter or page is a new query: it starts with `isPending` and the skeleton, never the
 * previous rows (no `placeholderData`, on purpose). It uses the app's default freshness (60 s) and
 * cache time, so coming back to a page you saw a moment ago (opening a receipt and going Back)
 * shows it at once with no new request. After that time it is read again in the background. A
 * payment can be paid, refunded or expire at any moment, so the page has a Refresh button
 * (`refetch`; `isFetching` says it is running) to read it now.
 */
export function useGetMyPaymentHistory(query: PaymentHistoryQuery) {
  return useQuery<
    { items: PaymentHistoryLineDto[]; meta: PaymentHistoryMeta },
    ApiError
  >({
    queryKey: paymentHistoryQueryKeys.list(query),
    queryFn: () => paymentHistoryApiService.listMyHistory(query),
    retry: false,
  });
}
