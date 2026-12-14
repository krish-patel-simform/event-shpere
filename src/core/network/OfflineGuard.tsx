"use client";

import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useHasElapsed } from "../hooks/use-has-elapsed";
import { Button } from "../ui";
import { OfflineState, type OfflineReason } from "./OfflineState";
import { useOnReconnect } from "./use-on-reconnect";
import { useQueryBlockage } from "./use-query-blockage";

/**
 * A request with no answer for this long is treated as a connection problem. Long enough for a slow
 * server (a cold start takes about 10 s), short enough that nobody stares at a skeleton for the
 * minute or so a weak connection would otherwise take to give up (15 s timeout, two retries).
 */
export const SLOW_AFTER_MS = 10_000;

/** What is on screen in place of the page, and what it is about (see OfflineState). */
type Shown = { reason: OfflineReason; subject: string | null };

/**
 * Wraps the page. While the page cannot load its data (offline, a network error, or no answer for a
 * long time), shows the offline message instead of a skeleton that would never end, with no reload.
 *
 * - A page that ALREADY has its data is never replaced: only queries with no data count (see
 *   query-blockage-store.ts), and the app-wide offline notice tells the user.
 * - The page is HIDDEN, not unmounted. Its requests keep running, so it comes back by itself as
 *   soon as its data arrives.
 * - It does NOT ask again on a timer. While the browser says it is offline nothing can pass, and a
 *   timer would only fill the network log with failures. It asks ONCE when the browser goes back
 *   online (useOnReconnect, which follows the browser's own online and offline events), and when the
 *   person clicks "Try again". A server that is dead while the browser still says "online" fires no
 *   event, so there "Try again" is the way back.
 */
export function OfflineGuard({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { isOffline, waitingSince, subject } = useQueryBlockage();
  const isSlow = useHasElapsed(waitingSince, SLOW_AFTER_MS);
  const blocked: OfflineReason | null = isOffline
    ? "offline"
    : isSlow
      ? "slow"
      : null;

  // What was on screen when a retry began, kept until that retry is over. Asking again puts a query
  // that never had data back to "pending", which on its own would remove the message for the length
  // of the retry (the message and the skeleton would take turns). While the retry runs the message
  // stays; it goes away only when the data arrives.
  const [held, setHeld] = useState<Shown | null>(null);
  const isRetrying = useRef(false);
  const shown: Shown | null = blocked ? { reason: blocked, subject } : held;

  const retry = useCallback(
    async (current: Shown) => {
      // One at a time: a retry that hangs on a weak connection must not be stacked with another.
      if (isRetrying.current) return;
      isRetrying.current = true;
      setHeld(current);
      // React Query keeps its OWN idea of "online", changed only by the browser's online/offline
      // events. If the event that said "back online" is missed, it would keep every request paused
      // for ever, whatever the network does. The browser's flag is the truth: copy it first.
      onlineManager.setOnline(navigator.onLine);
      try {
        // Asks again only for what is missing. "Who is logged in" is not asked: it opted out.
        await queryClient.refetchQueries({
          type: "active",
          predicate: (query) =>
            query.state.data === undefined && query.meta?.offlineOk !== true,
        });
      } finally {
        isRetrying.current = false;
        setHeld(null);
      }
    },
    [queryClient],
  );

  // The connection came back: ask once for what the page is missing. Only while the page is actually
  // held back by "offline" (the latest value is read through a ref, so this never re-attaches).
  const shownRef = useRef<Shown | null>(null);
  useEffect(() => {
    shownRef.current = shown;
  });
  useOnReconnect(() => {
    const current = shownRef.current;
    if (current?.reason === "offline") void retry(current);
  });

  return (
    <>
      {shown && (
        <OfflineState
          reason={shown.reason}
          subject={shown.subject ?? undefined}
          // No reload and no link: it only asks again for the data the page is missing.
          action={
            <Button
              variant="secondary"
              isPending={held !== null}
              onClick={() => void retry(shown)}
            >
              Try again
            </Button>
          }
        />
      )}
      <div hidden={shown !== null}>{children}</div>
    </>
  );
}
