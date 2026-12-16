"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { emailDeadLetterApiService } from "../api/email-dead-letter-api.service";
import { emailDeadLetterQueryKeys } from "./useGetEmailDeadLetterList";

/** Discards a failed email (the variable is its id) and refreshes the lists. */
export function useDiscardEmailDeadLetter() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    // Wrapped, so the service gets only the id (React Query would add a second argument).
    mutationFn: (jobId) => emailDeadLetterApiService.discard(jobId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: emailDeadLetterQueryKeys.lists,
      }),
  });
}
