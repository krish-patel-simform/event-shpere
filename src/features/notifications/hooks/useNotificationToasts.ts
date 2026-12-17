"use client";

import { useCallback, useState } from "react";
import type { NotificationDto } from "../schemas/notification.schema";

/** The most popups on screen at once; a burst keeps the newest and drops the oldest. */
export const MAX_VISIBLE_TOASTS = 3;

/**
 * The popups of notifications that arrived while the person was in the app: newest first, at most
 * MAX_VISIBLE_TOASTS. The same notification never shows twice (a reconnect can deliver the last one
 * again), and a person dismisses one by its id.
 */
export function useNotificationToasts() {
  const [toasts, setToasts] = useState<NotificationDto[]>([]);

  const push = useCallback((notification: NotificationDto) => {
    setToasts((current) =>
      current.some((toast) => toast.id === notification.id)
        ? current
        : [notification, ...current].slice(0, MAX_VISIBLE_TOASTS),
    );
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return { toasts, push, dismiss };
}
