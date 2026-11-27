"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";
import { paymentQueryKeys } from "./payment-cache";

/**
 * "Ask Stripe": for a buyer whose webhook is late or lost. The server reads the payment's intent
 * from Stripe and, only when Stripe says it succeeded, applies it exactly as the webhook would. The
 * answer is the payment as it stands afterwards, and it is put straight into the cache the page
 * reads, so the screen moves on (to "You are registered", or to a refund notice) without a second
 * request. Not retried by itself: a failure only means "try again", and the page keeps polling.
 */
export function useSyncMyPayment(paymentId: string) {
  const queryClient = useQueryClient();
  return useMutation<PaymentStatusDto, ApiError, void>({
    mutationFn: () => paymentApiService.syncMyPayment(paymentId),
    onSuccess: (payment) => {
      queryClient.setQueryData(paymentQueryKeys.payment(paymentId), payment);
    },
  });
}
