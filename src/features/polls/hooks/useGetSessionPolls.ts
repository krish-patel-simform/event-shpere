"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import { pollQueryKeys } from "./poll-cache";

/**
 * Gets the polls of one session. A 403 (no seat in the session) or a 404 (a session the caller may
 * not reach) is a final answer: asking again would not change it, so it is not retried. The live
 * stream (`usePollsStream`) writes into this same cache entry.
 */
export function useGetSessionPolls(sessionId: string) {
  return useQuery({
    queryKey: pollQueryKeys.list(sessionId),
    queryFn: () => pollApiService.listForSession(sessionId),
    retry: (failureCount, error) =>
      !(
        error instanceof ApiError &&
        (error.status === 403 || error.status === 404)
      ) && failureCount < 2,
  });
}
