"use client";

import { useEffect, useRef, useState } from "react";
import { secondsUntil } from "../utils/hold-countdown";

/**
 * Counts down to the end of the seat hold, once a second, and says so when it reaches 0. The end
 * time is the server's (`expiresAt`); this only shows the buyer how long is left. The browser's
 * clock may be a little off, so reaching 0 here is a reason to ask the server again, never proof
 * that the hold is over.
 *
 * `onEnd` is called once per end time. A new `expiresAt` (the hold was extended) starts a fresh
 * count and can end once more. The callback lives in a ref, so a parent that passes a new function
 * on every render does not restart the timer.
 */
export function useTrackHoldTime(expiresAt: string, onEnd?: () => void) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    secondsUntil(expiresAt, new Date()),
  );
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  useEffect(() => {
    let ended = false;
    function tick() {
      const left = secondsUntil(expiresAt, new Date());
      setSecondsLeft(left);
      if (left === 0 && !ended) {
        ended = true;
        onEndRef.current?.();
      }
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return { secondsLeft, ended: secondsLeft === 0 };
}
