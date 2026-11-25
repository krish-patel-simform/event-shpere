"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  paymentApiService,
  type MyPayoutAccount,
} from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/** Pauses the Stripe account (it stays on Stripe and can be connected again). */
export function useDisconnectPayoutAccount() {
  const queryClient = useQueryClient();
  return useMutation<MyPayoutAccount, ApiError, void>({
    mutationFn: () => paymentApiService.disconnectMyPayoutAccount(),
    onSuccess: (account) =>
      queryClient.setQueryData(paymentQueryKeys.myPayoutAccount, account),
  });
}
