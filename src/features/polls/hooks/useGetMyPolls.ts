"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { MyPollOrder, MyPollStatus } from "../schemas/my-polls.schemas";
import { pollQueryKeys } from "./poll-cache";

/** Events per page: "Show next 5". */
export const MY_POLLS_PAGE_SIZE = 5;

/**
 * Gets the signed-in person's polls in one status and order, five events at a time. Each call
 * of `fetchNextPage` adds the next five events to `data.pages`; a new status or order is a new
 * query (it starts from page 1 and shows its skeleton). A 403 is a final answer, so it is not
 * retried.
 */
export function useGetMyPolls(status: MyPollStatus, order: MyPollOrder) {
  return useInfiniteQuery({
    queryKey: pollQueryKeys.mine(status, order),
    queryFn: ({ pageParam }) =>
      pollApiService.listMine({
        status,
        order,
        page: pageParam,
        pageSize: MY_POLLS_PAGE_SIZE,
      }),
    initialPageParam: 1,
    // `total` counts events: another page exists while the pages seen do not cover them all.
    getNextPageParam: ({ meta }) =>
      meta.page * meta.pageSize < meta.total ? meta.page + 1 : undefined,
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
