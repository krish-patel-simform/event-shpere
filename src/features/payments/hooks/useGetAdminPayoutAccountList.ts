"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { AdminPayoutAccountDto } from "../schemas/stripe-payout-account.schema";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets every verified organizer with their payout account (admin only). The list is unpaged
 * (organizers are few), so the page filters and pages it in the browser. `isPending` until the
 * answer arrives, so the page shows its skeleton (no `placeholderData` on purpose).
 */
export function useGetAdminPayoutAccountList() {
  return useQuery<AdminPayoutAccountDto[], ApiError>({
    queryKey: paymentQueryKeys.adminPayoutAccounts,
    queryFn: () => paymentApiService.listPayoutAccountsForAdmin(),
    retry: false,
  });
}
