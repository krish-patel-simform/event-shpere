"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type {
  PlatformFeeListDto,
  PlatformFeeListQuery,
} from "../schemas/platform-fee.schemas";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets one page of the platform fee history (newest first). The answer's meta also carries the fee
 * in force and the next scheduled change. The page and its size are part of the key: a new page is
 * a new read, so it is `isPending` and the table shows its skeleton, never the previous page's
 * rows (no `placeholderData` on purpose). Any change to a fee reloads every page.
 */
export function useGetPlatformFeeList(query: PlatformFeeListQuery) {
  return useQuery<PlatformFeeListDto, ApiError>({
    queryKey: paymentQueryKeys.platformFeeList(query),
    queryFn: () => paymentApiService.listPlatformFees(query),
  });
}
