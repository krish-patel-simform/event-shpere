"use client";

import { useState } from "react";

/**
 * A "Refresh" button's logic: asks for every read of a screen again and says when that is going on.
 * `refreshing` stays true until all the reads have answered (an answer can also be an error: the
 * screen then shows its own error state), so a screen can show its skeleton in the meantime.
 * Pass the reads' `refetch` calls, e.g. `[() => live.refetch(), () => balance.refetch()]`.
 *
 * It is not the same as `isFetching`: React Query also fetches in the background (a tab coming
 * back into focus), and that should not blank the screen. Only the person's own click does.
 */
export function useRefresh(refetchers: readonly (() => Promise<unknown>)[]): {
  refreshing: boolean;
  refresh: () => void;
} {
  const [refreshing, setRefreshing] = useState(false);

  function refresh() {
    // A second click while the first is running does nothing.
    if (refreshing) return;
    setRefreshing(true);
    void Promise.allSettled(refetchers.map((refetch) => refetch())).finally(
      () => setRefreshing(false),
    );
  }

  return { refreshing, refresh };
}
