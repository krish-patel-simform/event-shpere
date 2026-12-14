"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * Whether the browser says it has a connection. Only a hint: `false` is reliable (no network at
 * all), but `true` only means "connected to a network", not "the internet works". A weak or
 * broken connection still says `true`, so a request that never answers must be noticed by other
 * means (see OfflineGuard).
 *
 * On the server, and while React hydrates, it is `true`, so the first render matches the server.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
