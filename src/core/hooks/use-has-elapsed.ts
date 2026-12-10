"use client";

import { useEffect, useState } from "react";

/**
 * True once `ms` milliseconds have passed since `since` (a timestamp from Date.now()). `null`
 * means "not waiting": always false. A new `since` starts a new wait, so it needs no reset.
 * One timer, set only while waiting (unlike useNow, which ticks all the time).
 */
export function useHasElapsed(since: number | null, ms: number): boolean {
  // Remembers WHICH wait has elapsed. A different `since` (a new wait) or null never matches it.
  const [elapsedFor, setElapsedFor] = useState<number | null>(null);

  useEffect(() => {
    if (since === null) return;
    const timer = setTimeout(
      () => setElapsedFor(since),
      Math.max(0, since + ms - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [since, ms]);

  return since !== null && elapsedFor === since;
}
