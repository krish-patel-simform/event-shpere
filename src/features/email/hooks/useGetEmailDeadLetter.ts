"use client";

import { useQuery } from "@tanstack/react-query";
import { emailDeadLetterApiService } from "../api/email-dead-letter-api.service";
import { emailDeadLetterQueryKeys } from "./useGetEmailDeadLetterList";

/**
 * Gets one failed email for its page. `enabled` is turned off once the admin retried or
 * discarded it: the email has left the queue, so asking again would only answer 404.
 */
export function useGetEmailDeadLetter(jobId: string, enabled = true) {
  return useQuery({
    queryKey: emailDeadLetterQueryKeys.detail(jobId),
    queryFn: () => emailDeadLetterApiService.get(jobId),
    enabled,
  });
}
