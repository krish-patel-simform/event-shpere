"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { sessionApiService } from "../api/session-api.service";
import { sessionQueryKeys } from "./session-cache";

/**
 * Gets one of the signed-in speaker's own sessions, for its page. A 404 (not theirs, or no such
 * session) and a 403 (not a speaker) are final answers: asking again would not change them, so
 * they are not retried.
 */
export function useGetMySession(sessionId: string) {
  return useQuery({
    queryKey: sessionQueryKeys.mineDetail(sessionId),
    queryFn: () => sessionApiService.getMine(sessionId),
    retry: (failureCount, error) =>
      !(
        error instanceof ApiError &&
        (error.status === 404 || error.status === 403)
      ) && failureCount < 2,
  });
}
