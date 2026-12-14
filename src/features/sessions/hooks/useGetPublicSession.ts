"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { isOfflineFailure } from "../../../core/api-client/network-error";
import { sessionApiService } from "../api/session-api.service";
import { sessionQueryKeys } from "./session-cache";

/**
 * Gets one session's public page. A session that is not public is a 404 (or a 400 for a badly
 * formed id), which is a final answer, so it is not retried.
 */
export function useGetPublicSession(slug: string, sessionId: string) {
  return useQuery({
    queryKey: sessionQueryKeys.publicDetail(slug, sessionId),
    queryFn: () => sessionApiService.getPublic(slug, sessionId),
    // The service worker may answer this from its saved copy while offline (see useGetPublicEvent).
    networkMode: "offlineFirst",
    retry: (failureCount, error) =>
      // Offline, a retry cannot work: show the error now instead of waiting.
      !isOfflineFailure(error) &&
      !(
        error instanceof ApiError &&
        (error.status === 404 || error.status === 400)
      ) &&
      failureCount < 2,
  });
}
