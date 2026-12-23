"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useGetUnreadNotificationCount } from "../hooks/useGetUnreadNotificationCount";
import { useNotificationToasts } from "../hooks/useNotificationToasts";
import { useNotificationsStream } from "../hooks/useNotificationsStream";
import { NOTIFICATION_ROUTES } from "../routes";
import { NotificationToasts } from "./NotificationToasts";

/** The most the badge writes; more than this reads "99+". */
const BADGE_MAX = 99;

/**
 * The bell in the top bar: a link to the notification center with the number of unread ones. For a
 * signed-in person only (a guest has no notifications). While the number loads, or when it cannot
 * be read, the bell shows without a badge: the link still works. The number is also in the
 * accessible name, because the badge itself is only a picture for screen readers.
 *
 * It also opens the app's ONE live connection (useNotificationsStream): the bell is in the top bar
 * of every page, so a new notification changes the number, and an open notification page, at once.
 * And it shows a popup for each notification that arrives while the person is in the app.
 */
export function NotificationBell() {
  const { toasts, push, dismiss } = useNotificationToasts();
  useNotificationsStream({ onNotification: push });
  const { data } = useGetUnreadNotificationCount();
  const count = data?.count ?? 0;

  return (
    <>
      <Link
        href={NOTIFICATION_ROUTES.list}
        aria-label={
          count > 0 ? `Notifications, ${count} unread` : "Notifications"
        }
        // inline-flex + a fixed size: an <a> is inline by default, and a border on an inline box is
        // drawn around the text line (the stray hook in the top bar), not as a square button.
        className="relative inline-flex size-9 items-center justify-center rounded-md border border-field bg-surface text-muted transition-colors hover:bg-surface-subtle hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <Bell aria-hidden="true" className="size-4" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-surface"
          >
            {count > BADGE_MAX ? `${BADGE_MAX}+` : count}
          </span>
        )}
      </Link>
      <NotificationToasts toasts={toasts} onDismiss={dismiss} />
    </>
  );
}
