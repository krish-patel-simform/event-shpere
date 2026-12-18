"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { notificationApiService } from "../api/notification-api.service";
import type { UnreadCountDto } from "../schemas/notification.schema";
import { notificationQueryKeys } from "./notification-cache";

/**
 * The number on the badge (route GET /me/notifications/unread-count). `enabled` is false for a
 * guest, who has no notifications and would only get a 401.
 */
export function useGetUnreadNotificationCount({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery<UnreadCountDto, ApiError>({
    queryKey: notificationQueryKeys.unreadCount,
    queryFn: () => notificationApiService.getUnreadCount(),
    enabled,
  });
}
