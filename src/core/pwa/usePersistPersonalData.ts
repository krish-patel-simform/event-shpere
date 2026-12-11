"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  restoreForOfflineStart,
  startPersonalPersistence,
  wipePersonalData,
} from "./personal-persistence";
import type { PersistRule } from "./query-persistence";

type Args = {
  /** Who the app knows is signed in right now (from the server, or restored from the device). */
  userId: string | null;
  /** The server said nobody is signed in (a 401): the session ended or expired. */
  signedOut: boolean;
  /**
   * The server cannot be reached and nobody is known yet: the case of opening the app offline. The
   * hook then restores whoever the device remembers, and calls `onRestoredOffline`.
   */
  openedOffline: boolean;
  /** Called after the device's user was restored, so the caller can ask the server again about them. */
  onRestoredOffline: () => void;
  /** What may be kept. Pass the same array every render (a module constant). */
  rules: readonly PersistRule[];
};

/**
 * Keeps the signed-in user's own data (the rules say which) on the device while they are signed
 * in, restores it when the app opens offline, and deletes it when the session is over. Renders
 * nothing; call it once, in the signed-in shell, BEFORE any early return.
 *
 * The user's own data is never kept by the service worker (it cannot tell whose it is). See
 * personal-persistence.ts for the rules of keeping and wiping.
 */
export function usePersistPersonalData({
  userId,
  signedOut,
  openedOffline,
  onRestoredOffline,
  rules,
}: Args) {
  const queryClient = useQueryClient();

  // The latest callback, without making the effect below run again when its identity changes.
  const restoredCallback = useRef(onRestoredOffline);
  useEffect(() => {
    restoredCallback.current = onRestoredOffline;
  });

  // Someone is signed in: restore what was stored for them, then keep saving. Starting is safe to
  // repeat, and starting for a different person deletes the previous person's record first.
  useEffect(() => {
    if (!userId) return;
    void startPersonalPersistence({ queryClient, rules, userId });
  }, [queryClient, rules, userId]);

  // The session is over (401). The page keeps showing what it shows; what is on the device goes.
  useEffect(() => {
    if (!signedOut) return;
    void wipePersonalData({
      queryClient,
      clearMemory: false,
      resetPublicLists: "ifHadData",
    });
  }, [queryClient, signedOut]);

  // Opened with no connection and nobody known: bring back the person the device remembers.
  useEffect(() => {
    if (!openedOffline || userId) return;
    let stopped = false;
    void restoreForOfflineStart({ queryClient, rules }).then((restored) => {
      if (restored && !stopped) restoredCallback.current();
    });
    return () => {
      stopped = true;
    };
  }, [openedOffline, queryClient, rules, userId]);
}
