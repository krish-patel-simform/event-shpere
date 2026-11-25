"use client";

import { useQuery } from "@tanstack/react-query";
import { paymentApiService } from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets the platform fee in force and the whole history (scheduled changes included). There is no
 * filter, so one query serves the page; it is `isPending` until the answer arrives and the page
 * shows its skeleton (no `placeholderData` on purpose).
 */
export function useGetPlatformFeeList() {
  return useQuery({
    queryKey: paymentQueryKeys.platformFees,
    queryFn: () => paymentApiService.listPlatformFees(),
  });
}
