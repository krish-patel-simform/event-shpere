"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";
import { pollDelayMs } from "../utils/confirmation-polling";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets one of the signed-in user's payments from OUR server: amounts, status, when the hold ends,
 * why the last card failed. It is the truth for the checkout page (never Stripe's browser answer).
 * `isPending` until it arrives, so the page shows its skeleton.
 *
 * Always read again when the page opens, and never show an old copy while that happens: an old
 * copy could still say "ready" for a payment that has since been paid or has expired. `staleTime: 0`
 * only makes it fetch again; by itself it would still hand back the copy kept in memory (5 minutes
 * by default) with no loading state. `gcTime: 0` drops the copy the moment the page is left, so a
 * new visit starts with `isPending` and the skeleton. While the page stays open the copy is kept,
 * so polling and "Check again" keep updating it in place.
 *
 * `waitingSince` (a `Date.now()` value) turns on polling: from the moment Stripe took the card, the
 * payment is read every couple of seconds until the webhook has moved it out of `pending`, and
 * for a bounded time only (see `pollDelayMs`). A failed read during polling keeps the last answer.
 */
export function useGetMyPayment(
  paymentId: string,
  { waitingSince = null }: { waitingSince?: number | null } = {},
) {
  return useQuery<PaymentStatusDto, ApiError>({
    queryKey: paymentQueryKeys.payment(paymentId),
    queryFn: () => paymentApiService.getMyPayment(paymentId),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (query) => {
      if (waitingSince === null) return false;
      if (query.state.data && query.state.data.status !== "pending") {
        return false;
      }
      return pollDelayMs(Date.now() - waitingSince);
    },
  });
}
