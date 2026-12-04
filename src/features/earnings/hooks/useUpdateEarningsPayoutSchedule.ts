"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import type {
  UpdatePayoutScheduleBody,
  UpdatePayoutScheduleResponse,
} from "../../../core/stripe/payout-schedule.schemas";
import { earningsApiService } from "../api/earnings-api.service";
import type { EarningsBalanceDto } from "../schemas/earnings-balance.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Changes how often Stripe pays the organizer's money to their bank. Call `mutate(body)`.
 * On success the answer (what Stripe says AFTER the change) is written into the balance read, so
 * the "Payout interval" tile shows it at once without asking Stripe a second time. On failure
 * (409 or 503) nothing changed and the balance read is left as it was.
 */
export function useUpdateEarningsPayoutSchedule() {
  const queryClient = useQueryClient();
  return useMutation<
    UpdatePayoutScheduleResponse,
    ApiError,
    UpdatePayoutScheduleBody
  >({
    mutationFn: (body) => earningsApiService.updatePayoutSchedule(body),
    onSuccess: ({ schedule, scheduleLabel }) => {
      queryClient.setQueryData<EarningsBalanceDto>(
        earningsQueryKeys.balance,
        (balance) =>
          balance
            ? {
                ...balance,
                account: { ...balance.account, schedule, scheduleLabel },
              }
            : balance,
      );
    },
  });
}
