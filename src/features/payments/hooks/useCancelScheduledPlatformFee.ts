"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import { reloadPlatformFees } from "./payment-cache";

/**
 * Cancels a fee change that has not started yet. Call `mutate()` with no variable. The list is
 * reloaded after a failure too: a 409 means the fee started meanwhile and a 404 that it is gone,
 * and the page must then show what is true now.
 */
export function useCancelScheduledPlatformFee(feeId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: () => paymentApiService.cancelScheduledPlatformFee(feeId),
    onSettled: () => reloadPlatformFees(queryClient),
  });
}
