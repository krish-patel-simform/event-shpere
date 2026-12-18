"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { notificationApiService } from "../api/notification-api.service";
import type { ReadAllResultDto } from "../schemas/notification.schema";
import { invalidateNotifications } from "./notification-cache";

/** Marks every unread notification read (route POST /me/notifications/read-all). */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation<ReadAllResultDto, ApiError, void>({
    mutationFn: () => notificationApiService.markAllRead(),
    onSettled: () => invalidateNotifications(queryClient),
  });
}
