"use client";

import { useIsOffline } from "./use-is-offline";

/**
 * The reason under a disabled button that needs the server. Shows only while offline, so the
 * caller can always render it. Pair it with `disabled={useIsOffline()}` on the button.
 */
export function NeedsConnectionNote({ action }: { action?: string }) {
  const offline = useIsOffline();
  if (!offline) return null;
  return (
    <p role="status" className="text-sm text-muted">
      {action
        ? `You're offline. Reconnect to ${action}.`
        : "You're offline. This needs a connection."}
    </p>
  );
}
