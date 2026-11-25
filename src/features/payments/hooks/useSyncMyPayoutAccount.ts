"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  paymentApiService,
  type MyPayoutAccount,
} from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/** Reads Stripe again ("Refresh status", and once after Stripe sends the organizer back). */
export function useSyncMyPayoutAccount() {
  const queryClient = useQueryClient();
  return useMutation<MyPayoutAccount, ApiError, void>({
    mutationFn: () => paymentApiService.syncMyPayoutAccount(),
    // The answer is the fresh account: put it in the cache, no second request. A read that was
    // already running could still answer with the older row, so it is cancelled first.
    onSuccess: async (account) => {
      await queryClient.cancelQueries({
        queryKey: paymentQueryKeys.myPayoutAccount,
      });
      queryClient.setQueryData(paymentQueryKeys.myPayoutAccount, account);
    },
  });
}
