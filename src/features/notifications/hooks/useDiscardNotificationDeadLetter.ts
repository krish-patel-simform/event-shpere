"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { notificationDeadLetterApiService } from "../api/notification-dead-letter-api.service";
import type { NotificationDeadLetterParam } from "../schemas/notification-dead-letter.schema";
import { notificationDeadLetterQueryKeys } from "./useGetNotificationDeadLetterList";

/** Discards a failed notification (the variable is its channel and id) and refreshes the lists. */
export function useDiscardNotificationDeadLetter() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, NotificationDeadLetterParam>({
    // Wrapped, so the service gets only the target (React Query would add a second argument).
    mutationFn: (target) => notificationDeadLetterApiService.discard(target),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: notificationDeadLetterQueryKeys.lists,
      }),
  });
}
