"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService, type StripeLink } from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Closes the Stripe account for good and starts a new one. Call `mutate()`, then send the browser
 * to `data.url` (the new account's onboarding). The saved account changed, so it is reloaded.
 */
export function useReplacePayoutAccount() {
  const queryClient = useQueryClient();
  return useMutation<StripeLink, ApiError, void>({
    mutationFn: () => paymentApiService.replaceMyPayoutAccount(),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: paymentQueryKeys.myPayoutAccount,
      }),
  });
}
