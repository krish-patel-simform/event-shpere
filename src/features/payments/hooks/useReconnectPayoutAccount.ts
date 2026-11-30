"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  paymentApiService,
  type MyPayoutAccount,
} from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/** Connects a paused Stripe account again: the same account, no new onboarding. */
export function useReconnectPayoutAccount() {
  const queryClient = useQueryClient();
  return useMutation<MyPayoutAccount, ApiError, void>({
    mutationFn: () => paymentApiService.reconnectMyPayoutAccount(),
    onSuccess: (account) =>
      queryClient.setQueryData(paymentQueryKeys.myPayoutAccount, account),
  });
}
