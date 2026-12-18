"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  ApiError,
  PageMeta,
} from "../../../core/api-client/base-api.service";
import { notificationApiService } from "../api/notification-api.service";
import type {
  NotificationDto,
  NotificationListQuery,
} from "../schemas/notification.schema";
import { notificationQueryKeys } from "./notification-cache";

/**
 * One page of the signed-in user's notifications (route GET /me/notifications). A new tab or page
 * is a new query: it shows the skeleton, never the rows of the one before.
 */
export function useGetNotificationList(query: NotificationListQuery) {
  return useQuery<{ items: NotificationDto[]; meta: PageMeta }, ApiError>({
    queryKey: notificationQueryKeys.list(query),
    queryFn: () => notificationApiService.listMine(query),
  });
}
