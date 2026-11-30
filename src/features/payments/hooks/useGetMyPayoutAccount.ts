"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  paymentApiService,
  type MyPayoutAccount,
} from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets the organizer's own Stripe payout account (null before they start). It reads our database
 * only; the return sync and the webhook are what bring Stripe's changes in. `isPending` until the
 * answer arrives, so the page shows its skeleton (no `placeholderData` on purpose). No retry: a 403
 * ORGANIZER_NOT_VERIFIED is an answer, not a failure to repeat.
 */
export function useGetMyPayoutAccount() {
  return useQuery<MyPayoutAccount, ApiError>({
    queryKey: paymentQueryKeys.myPayoutAccount,
    queryFn: () => paymentApiService.getMyPayoutAccount(),
    retry: false,
  });
}
