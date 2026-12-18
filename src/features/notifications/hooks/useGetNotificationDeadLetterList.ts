"use client";

import { useQuery } from "@tanstack/react-query";
import {
  notificationDeadLetterApiService,
  type ListNotificationDeadLettersParams,
} from "../api/notification-dead-letter-api.service";

/**
 * One place for the keys: retrying or discarding invalidates `lists`, which refreshes every page
 * of the list (a failed delivery may have left it).
 */
export const notificationDeadLetterQueryKeys = {
  all: ["notification-dead-letters"] as const,
  lists: ["notification-dead-letters", "list"] as const,
  list: (params: ListNotificationDeadLettersParams) =>
    ["notification-dead-letters", "list", params] as const,
};

/**
 * Gets one page of failed notifications for the admin. A new page or filter is a new query: it is
 * `isPending` until its own rows arrive, so the page shows the skeleton and never the rows of the
 * previous one (no `placeholderData` on purpose).
 */
export function useGetNotificationDeadLetterList(
  params: ListNotificationDeadLettersParams,
) {
  return useQuery({
    queryKey: notificationDeadLetterQueryKeys.list(params),
    queryFn: () => notificationDeadLetterApiService.list(params),
  });
}
