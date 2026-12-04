"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import type {
  UpdatePayoutScheduleBody,
  UpdatePayoutScheduleResponse,
} from "../../../core/stripe/payout-schedule.schemas";
import { revenueApiService } from "../api/revenue-api.service";
import type { RevenueBalanceDto } from "../schemas/revenue-payouts.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Changes how often Stripe pays the PLATFORM's balance to the platform bank. Call `mutate(body)`.
 * On success the answer (what Stripe says AFTER the change) is written into the balance read, so
 * the "Payout interval" tile shows it at once without asking Stripe a second time. On failure
 * (409 or 503) nothing changed and the balance read is left as it was.
 */
export function useUpdateRevenuePayoutSchedule() {
  const queryClient = useQueryClient();
  return useMutation<
    UpdatePayoutScheduleResponse,
    ApiError,
    UpdatePayoutScheduleBody
  >({
    mutationFn: (body) => revenueApiService.updatePayoutSchedule(body),
    onSuccess: ({ schedule, scheduleLabel }) => {
      queryClient.setQueryData<RevenueBalanceDto>(
        revenueQueryKeys.balance,
        (balance) =>
          balance ? { ...balance, schedule, scheduleLabel } : balance,
      );
    },
  });
}
