"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { notificationApiService } from "../api/notification-api.service";
import { invalidateNotifications } from "./notification-cache";

/** Marks one notification read (route PATCH /me/notifications/[id]/read). Variable: its id. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (id) => notificationApiService.markRead(id),
    onSettled: () => invalidateNotifications(queryClient),
  });
}
