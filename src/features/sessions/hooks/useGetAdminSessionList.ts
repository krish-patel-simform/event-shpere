"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { sessionApiService } from "../api/session-api.service";
import type { ListAdminSessionsRequest } from "../schemas/admin-sessions.schemas";
import { sessionQueryKeys } from "./session-cache";

/**
 * Gets one page of every session of every event, for the admin's "Manage sessions". Every control
 * of the page (tab, search, event, organizer, format, type, page) is part of the query key, so a
 * new choice is a new query: it shows the skeleton, never the rows of the previous one. A 403 (not
 * an admin) is a final answer, so it is not retried.
 */
export function useGetAdminSessionList(query: ListAdminSessionsRequest) {
  return useQuery({
    queryKey: sessionQueryKeys.admin(query),
    queryFn: () => sessionApiService.listAll(query),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
