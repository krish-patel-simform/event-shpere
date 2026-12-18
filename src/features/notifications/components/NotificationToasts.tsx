"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/src/core/ui";
import type { NotificationDto } from "../schemas/notification.schema";
import {
  NOTIFICATION_TYPE_META,
  TONE_CLASSES,
} from "../utils/notification-types";

/** A popup goes away by itself after this long, unless the person is pointing at it. */
const AUTO_DISMISS_MS = 8_000;

/**
 * One popup: the icon of the type, the title, the start of the message, and the link of the
 * notification ("View ticket"). It closes itself after AUTO_DISMISS_MS, but not while the mouse is
 * over it or the keyboard is inside it, so nobody loses a link they are about to press.
 */
function NotificationToast({
  notification,
  onDismiss,
}: {
  notification: NotificationDto;
  onDismiss: (id: string) => void;
}) {
  const { icon: Icon, tone } = NOTIFICATION_TYPE_META[notification.type];
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDismiss(notification.id), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [paused, notification.id, onDismiss]);

  return (
    <li
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line bg-surface p-4 shadow-lg"
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          TONE_CLASSES[tone],
        )}
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="wrap-break-word font-semibold">{notification.title}</p>
        {notification.body && (
          <p className="mt-0.5 line-clamp-2 wrap-break-word text-sm text-muted">
            {notification.body}
          </p>
        )}
        {notification.action && (
          <Link
            href={notification.action.href}
            onClick={() => onDismiss(notification.id)}
            className="mt-1.5 inline-block text-sm font-semibold text-link hover:underline"
          >
            {notification.action.label}
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(notification.id)}
        aria-label={`Dismiss: ${notification.title}`}
        className="rounded p-1 text-muted hover:bg-surface-subtle"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

/**
 * The popups of new notifications, in the corner of the screen (the bottom of a phone). A polite
 * live region, so a screen reader announces a new one without taking the focus. Drawn into
 * <body>, so the top bar's own layout can never clip or move it. Nothing is drawn while there is
 * no popup (and nothing on the server).
 */
export function NotificationToasts({
  toasts,
  onDismiss,
}: {
  toasts: readonly NotificationDto[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="region"
      aria-label="New notifications"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:inset-x-auto sm:right-4 sm:w-96"
    >
      <ul className="flex flex-col-reverse gap-2">
        {toasts.map((notification) => (
          <NotificationToast
            key={notification.id}
            notification={notification}
            onDismiss={onDismiss}
          />
        ))}
      </ul>
    </div>,
    document.body,
  );
}
