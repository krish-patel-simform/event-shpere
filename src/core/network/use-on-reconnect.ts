"use client";

import { useEffect, useRef } from "react";
import { useOnlineStatus } from "./use-online-status";

/**
 * Calls `onReconnect` once each time the browser goes from "offline" back to "online".
 *
 * It is built on {@link useOnlineStatus}, which holds `navigator.onLine` as state and follows the
 * browser's own online and offline events. That is the whole mechanism: no timer, no polling. While
 * the browser says it is offline nothing can pass, so nothing is asked; when it says the connection is
 * back, the caller asks ONCE for what it is missing.
 *
 * - It does not call on the first render, and not while the browser stays online (a page that loads
 *   fine, or a server that is down while the browser still says "online", gives no event).
 * - A page that loads while already offline still counts: the state flips from `true` (the value
 *   used while React hydrates) to `false`, and the later return to online is a reconnect.
 */
export function useOnReconnect(onReconnect: () => void) {
  const online = useOnlineStatus();

  // The latest callback, so a new function every render does not matter.
  const callbackRef = useRef(onReconnect);
  useEffect(() => {
    callbackRef.current = onReconnect;
  });

  const wasOfflineRef = useRef(!online);
  useEffect(() => {
    if (!online) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      callbackRef.current();
    }
  }, [online]);
}
