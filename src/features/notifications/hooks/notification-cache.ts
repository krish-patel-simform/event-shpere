import type { QueryClient } from "@tanstack/react-query";
import type { NotificationListQuery } from "../schemas/notification.schema";

/** One place for the keys of the notifications feature. */
export const notificationQueryKeys = {
  all: ["notifications"] as const,
  /** Every page of the list, whatever the tab: the start of each list key below. */
  lists: ["notifications", "list"] as const,
  /** One page of the list: the tab, the page and the page size are part of the key. */
  list: (query: NotificationListQuery) =>
    ["notifications", "list", query] as const,
  /** The number on the badge. */
  unreadCount: ["notifications", "unread-count"] as const,
};

/**
 * After any change (a notification was read): the list and the badge are read again. Both are
 * private and never cached by the CDN, so a refetch always gets the answer.
 */
export function invalidateNotifications(
  queryClient: QueryClient,
): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: notificationQueryKeys.all,
  });
}
