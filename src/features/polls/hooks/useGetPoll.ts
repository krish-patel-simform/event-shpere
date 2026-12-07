"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import { pollQueryKeys } from "./poll-cache";

/**
 * Gets one poll with its event and session, for the poll's own page. A 403 (no seat in the
 * session) or a 404 (no such poll, or a draft) is a final answer: asking again would not change
 * it, so it is not retried. The live stream (`usePollsStream`) writes into this same cache entry.
 */
export function useGetPoll(pollId: string) {
  return useQuery({
    queryKey: pollQueryKeys.detail(pollId),
    queryFn: () => pollApiService.get(pollId),
    retry: (failureCount, error) =>
      !(
        error instanceof ApiError &&
        (error.status === 403 || error.status === 404)
      ) && failureCount < 2,
  });
}
