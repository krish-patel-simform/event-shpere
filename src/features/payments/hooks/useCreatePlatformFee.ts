"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type {
  CreatePlatformFeeBody,
  PlatformFeeDto,
} from "../schemas/platform-fee.schemas";
import { reloadPlatformFees } from "./payment-cache";

/** Sets a new platform fee, now or from a later time. Call `mutate(body)`. */
export function useCreatePlatformFee() {
  const queryClient = useQueryClient();
  return useMutation<PlatformFeeDto, ApiError, CreatePlatformFeeBody>({
    mutationFn: (body) => paymentApiService.createPlatformFee(body),
    onSuccess: () => reloadPlatformFees(queryClient),
  });
}
