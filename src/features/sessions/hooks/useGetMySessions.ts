"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { sessionApiService } from "../api/session-api.service";
import type { ListMySessionsRequest } from "../schemas/my-sessions.schemas";
import { sessionQueryKeys } from "./session-cache";

/**
 * Gets one page of the signed-in speaker's own sessions. Every control of the page (tab, search,
 * event, format, sort, page) is part of the query key, so a new choice is a new query: it shows
 * the skeleton, never the rows of the previous one. A 403 (not a speaker) is a final answer, so
 * it is not retried.
 */
export function useGetMySessions(query: ListMySessionsRequest) {
  return useQuery({
    queryKey: sessionQueryKeys.mine(query),
    queryFn: () => sessionApiService.listMine(query),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
