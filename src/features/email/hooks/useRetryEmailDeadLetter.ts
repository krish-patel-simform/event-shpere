"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { emailDeadLetterApiService } from "../api/email-dead-letter-api.service";
import type { RetryEmailDeadLetterDto } from "../schemas/email-dead-letter.schemas";
import { emailDeadLetterQueryKeys } from "./useGetEmailDeadLetterList";

/**
 * Retries a failed email (the variable is its id): it goes back to the email queue and leaves the
 * list. If it fails again it comes back, so the lists are refreshed.
 */
export function useRetryEmailDeadLetter() {
  const queryClient = useQueryClient();
  return useMutation<RetryEmailDeadLetterDto, ApiError, string>({
    // Wrapped, so the service gets only the id (React Query would add a second argument).
    mutationFn: (jobId) => emailDeadLetterApiService.retry(jobId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: emailDeadLetterQueryKeys.lists,
      }),
  });
}
