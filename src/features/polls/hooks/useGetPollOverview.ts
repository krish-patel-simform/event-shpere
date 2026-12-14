"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { ListPollOverviewRequest } from "../schemas/polls-overview.schemas";
import { pollQueryKeys } from "./poll-cache";

/** Events per page: "Show next 5 events". */
export const POLL_OVERVIEW_PAGE_SIZE = 5;

/**
 * Gets the polls overview of whoever manages polls, five events at a time. Each call of
 * `fetchNextPage` adds the next five events to `data.pages`; a new status tab, event or organizer
 * is a new query (it starts from page 1 and shows its skeleton, never the previous rows). A 403
 * (someone who manages no polls) is a final answer, so it is not retried.
 */
export function useGetPollOverview(
  filters: Omit<ListPollOverviewRequest, "page" | "pageSize">,
) {
  return useInfiniteQuery({
    queryKey: pollQueryKeys.overview(filters),
    queryFn: ({ pageParam }) =>
      pollApiService.getOverview({
        ...filters,
        page: pageParam,
        pageSize: POLL_OVERVIEW_PAGE_SIZE,
      }),
    initialPageParam: 1,
    // `total` counts events: another page exists while the pages seen do not cover them all.
    getNextPageParam: ({ meta }) =>
      meta.page * meta.pageSize < meta.total ? meta.page + 1 : undefined,
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
