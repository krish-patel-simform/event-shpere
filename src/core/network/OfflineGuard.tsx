"use client";

import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, type ReactNode } from "react";
import { useHasElapsed } from "../hooks/use-has-elapsed";
import { Button } from "../ui";
import { OfflineState } from "./OfflineState";
import { useQueryBlockage } from "./use-query-blockage";

/**
 * A request with no answer for this long is treated as a connection problem. Long enough for a slow
 * server (a cold start takes about 10 s), short enough that nobody stares at a skeleton for the
 * minute or so a weak connection would otherwise take to give up (15 s timeout, two retries).
 */
export const SLOW_AFTER_MS = 10_000;

/** While the offline message is shown, the missing data is asked for again this often. */
export const AUTO_RETRY_MS = 5_000;

/**
 * Wraps the page. While the page cannot load its data (offline, a network error, or no answer for a
 * long time), shows the offline message instead of a skeleton that would never end, with no reload.
 *
 * - A page that ALREADY has its data is never replaced: only queries with no data count (see
 *   query-blockage-store.ts), and the app-wide offline notice tells the user.
 * - The page is HIDDEN, not unmounted. Its requests keep running, so it comes back by itself as
 *   soon as its data arrives.
 * - While the offline message is shown it asks again every few seconds, so the page returns by
 *   itself when the connection does. It cannot rely on the browser's "online" event: that is not
 *   reliable (a weak connection never fires it, and a failed request is not retried by itself).
 */
export function OfflineGuard({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { isOffline, waitingSince } = useQueryBlockage();
  const isSlow = useHasElapsed(waitingSince, SLOW_AFTER_MS);
  const reason = isOffline ? "offline" : isSlow ? "slow" : null;

  const retry = useCallback(() => {
    // React Query keeps its OWN idea of "online", changed only by the browser's online/offline
    // events. If the event that said "back online" is missed, it would keep every request paused
    // for ever, whatever the network does. The browser's flag is the truth: copy it first.
    onlineManager.setOnline(navigator.onLine);
    // Asks again only for what is missing. "Who is logged in" is not asked: it opted out.
    void queryClient.refetchQueries({
      type: "active",
      predicate: (query) =>
        query.state.data === undefined && query.meta?.offlineOk !== true,
    });
  }, [queryClient]);

  // Only for "offline": for "slow" the requests are still running, and asking again would restart them.
  useEffect(() => {
    if (reason !== "offline") return;
    const timer = setInterval(retry, AUTO_RETRY_MS);
    return () => clearInterval(timer);
  }, [reason, retry]);

  return (
    <>
      {reason && (
        <OfflineState
          reason={reason}
          // No reload and no link: it only asks again for the data the page is missing.
          action={
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          }
        />
      )}
      <div hidden={reason !== null}>{children}</div>
    </>
  );
}
