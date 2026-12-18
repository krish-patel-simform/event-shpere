"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  notificationStreamEventSchema,
  type NotificationDto,
  type NotificationStreamEvent,
  type UnreadCountDto,
} from "../schemas/notification.schema";
import {
  invalidateNotifications,
  notificationQueryKeys,
} from "./notification-cache";

const STREAM_URL = "/api/me/notifications/stream";

/** After the browser gave up on the stream, the first new try waits this long, then twice as long. */
const RECONNECT_BASE_MS = 5_000;
const RECONNECT_MAX_MS = 60_000;
const RECONNECT_MAX_TRIES = 5;

/** The event in one stream message, or null when the text is not JSON or does not fit. */
function parseMessage(text: string): NotificationStreamEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null; // not JSON at all: ignore it instead of throwing inside the listener
  }
  const parsed = notificationStreamEventSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Keeps the notification list and the bell's number live. Opens ONE EventSource for the whole app
 * (the browser sends the cookie by itself, same origin) and, for every `notification` message, puts
 * the unread count straight into the cache and reads the list again, so the bell and the page change
 * without a refresh. Call it once, in the top bar, never once per component.
 *
 * The browser reconnects by itself when the server ends the stream (about every 55 s) and sends
 * the id of the last notification it got, so nothing is missed. Every (re)connection also reads
 * the list and the count again, which covers a gap the id cannot (a person with no notification yet).
 *
 * When the browser GIVES UP (an HTTP error such as an expired login, which an EventSource never
 * retries), a new connection is tried a few times, each after a longer wait. The read that runs
 * first goes through the app's normal request client, which renews an expired login on a 401.
 */
export function useNotificationsStream({
  enabled = true,
  onNotification,
}: {
  enabled?: boolean;
  /**
   * Called once for each notification that arrives LIVE (never for the ones the list already
   * had): the popup uses it. Kept in a ref, so a new function each render never reconnects.
   */
  onNotification?: (notification: NotificationDto) => void;
} = {}) {
  const queryClient = useQueryClient();
  const onNotificationRef = useRef(onNotification);
  useEffect(() => {
    onNotificationRef.current = onNotification;
  });

  useEffect(() => {
    // Not in the browser (a test, an old browser) or switched off: nothing to open.
    if (!enabled || typeof EventSource === "undefined") return;

    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    let stopped = false;

    function connect() {
      if (stopped) return;
      const next = new EventSource(STREAM_URL);
      source = next;

      next.addEventListener("open", () => {
        tries = 0; // a working connection: forget earlier failures
        void invalidateNotifications(queryClient);
      });

      next.addEventListener("notification", (event) => {
        // Zod on every message, like every API answer. A message that does not fit is ignored:
        // the next one, or the next connection, fixes the page.
        const message = parseMessage((event as MessageEvent<string>).data);
        if (!message) return;
        queryClient.setQueryData<UnreadCountDto>(
          notificationQueryKeys.unreadCount,
          { count: message.unreadCount },
        );
        void queryClient.invalidateQueries({
          queryKey: notificationQueryKeys.lists,
        });
        // The popup. A callback that throws must not stop the count and the list above.
        try {
          onNotificationRef.current?.(message.notification);
        } catch {
          // ignore: the page already updated
        }
      });

      next.addEventListener("error", () => {
        // CONNECTING = the browser is already retrying (the planned end of a stream). CLOSED =
        // it gave up: try again ourselves, a few times, each after a longer wait.
        if (next.readyState !== EventSource.CLOSED) return;
        next.close();
        if (stopped || tries >= RECONNECT_MAX_TRIES) return;
        const wait = Math.min(RECONNECT_BASE_MS * 2 ** tries, RECONNECT_MAX_MS);
        tries += 1;
        // Read first: a 401 here renews the login, so the next connection is let in.
        void invalidateNotifications(queryClient);
        timer = setTimeout(connect, wait);
      });
    }

    connect();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      source?.close(); // when the top bar goes away (logout) or `enabled` turns off
    };
  }, [enabled, queryClient]);
}
