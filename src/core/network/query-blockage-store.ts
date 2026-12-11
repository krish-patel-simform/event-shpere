import type { Query, QueryClient } from "@tanstack/react-query";
import { isNetworkError } from "../api-client/network-error";

export type QueryBlockage = {
  /**
   * An on-screen query has no data and cannot get any: it is paused because the browser says it is
   * offline, or it failed with a network error (no answer at all).
   */
  isOffline: boolean;
  /**
   * When the longest-waiting on-screen query started waiting for its FIRST answer (Date.now()), or
   * null if none is waiting. A weak connection says "online" and never fails, so waiting is the
   * only sign of it.
   */
  waitingSince: number | null;
  /**
   * What the page that cannot load is about, when its query says so with `meta: { offlineSubject }`
   * ("agenda", "tickets"). The offline message then says "Your agenda isn't saved on this device
   * yet" instead of the general text. Null for a page that does not say.
   */
  subject: string | null;
};

export const NO_BLOCKAGE: QueryBlockage = {
  isOffline: false,
  waitingSince: null,
  subject: null,
};

/**
 * Only queries that matter for "this page cannot load":
 * - on screen (active), so a page the user left does not count;
 * - with NO data yet. A page that already loaded keeps showing what it has, so a refetch that fails
 *   or is paused never blocks it (the banner tells the user instead);
 * - not marked `meta: { offlineOk: true }`. A query that is EXPECTED to fail offline says so, for
 *   example "who is logged in" (never saved on purpose): it must not hide a saved page.
 */
function counts(query: Query): boolean {
  return (
    query.isActive() &&
    query.state.data === undefined &&
    query.meta?.offlineOk !== true
  );
}

/**
 * Watches the query cache and says whether the page on screen can load. It is a plain store (no
 * React), read with useSyncExternalStore (see use-query-blockage.ts).
 * `now` is only replaced by tests.
 */
export function createQueryBlockageStore(
  queryClient: QueryClient,
  now: () => number = Date.now,
) {
  const cache = queryClient.getQueryCache();
  const listeners = new Set<() => void>();
  // When each waiting query started waiting, by query hash.
  const waitingStartedAt = new Map<string, number>();
  let stopWatchingCache: (() => void) | null = null;

  function compute(): QueryBlockage {
    let isOffline = false;
    let subject: string | null = null;
    const stillWaiting = new Set<string>();

    for (const query of cache.getAll()) {
      if (!counts(query)) continue;
      const { status, fetchStatus, error } = query.state;

      if (
        fetchStatus === "paused" ||
        (status === "error" && isNetworkError(error))
      ) {
        isOffline = true;
        const named = query.meta?.offlineSubject;
        if (subject === null && typeof named === "string") subject = named;
      }
      if (status === "pending" && fetchStatus === "fetching") {
        stillWaiting.add(query.queryHash);
        if (!waitingStartedAt.has(query.queryHash)) {
          waitingStartedAt.set(query.queryHash, now());
        }
      }
    }

    // A query that got its answer (or left the screen) no longer counts as waiting.
    for (const hash of [...waitingStartedAt.keys()]) {
      if (!stillWaiting.has(hash)) waitingStartedAt.delete(hash);
    }
    const waitingSince =
      waitingStartedAt.size > 0 ? Math.min(...waitingStartedAt.values()) : null;

    return { isOffline, waitingSince, subject };
  }

  let snapshot = compute();

  function refresh() {
    const next = compute();
    // Keep the SAME object while nothing changed: useSyncExternalStore compares by reference.
    if (
      next.isOffline === snapshot.isOffline &&
      next.waitingSince === snapshot.waitingSince &&
      next.subject === snapshot.subject
    ) {
      return;
    }
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!stopWatchingCache) {
        stopWatchingCache = cache.subscribe(refresh);
        refresh(); // the cache may have changed since the last time anyone listened
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopWatchingCache?.();
          stopWatchingCache = null;
        }
      };
    },
    getSnapshot: () => snapshot,
  };
}

export type QueryBlockageStore = ReturnType<typeof createQueryBlockageStore>;
