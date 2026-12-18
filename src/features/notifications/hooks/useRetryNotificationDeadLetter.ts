"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { notificationDeadLetterApiService } from "../api/notification-dead-letter-api.service";
import type {
  NotificationDeadLetterParam,
  RetryNotificationDeadLetterDto,
} from "../schemas/notification-dead-letter.schema";
import { notificationDeadLetterQueryKeys } from "./useGetNotificationDeadLetterList";

/**
 * Retries a failed notification (the variable is its channel and id): it goes back to its
 * channel's queue and leaves the list. If it fails again it comes back, so the lists are refreshed.
 */
export function useRetryNotificationDeadLetter() {
  const queryClient = useQueryClient();
  return useMutation<
    RetryNotificationDeadLetterDto,
    ApiError,
    NotificationDeadLetterParam
  >({
    // Wrapped, so the service gets only the target (React Query would add a second argument).
    mutationFn: (target) => notificationDeadLetterApiService.retry(target),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: notificationDeadLetterQueryKeys.lists,
      }),
  });
}
