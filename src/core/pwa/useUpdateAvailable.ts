"use client";

import { useSerwist } from "@serwist/next/react";
import { useCallback, useEffect, useRef, useState } from "react";

/** How often a tab that stays open asks "is there a new version?". Browsers only ask on navigation. */
export const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** If the new version has not taken over this long after Refresh, the button works again. */
export const APPLY_TIMEOUT_MS = 8_000;

type Options = {
  /** How the page is loaded again. Replaced in tests; the real one reloads the document. */
  reload?: () => void;
};

/**
 * Knows when a NEW version of the app is ready, and applies it when the user says so.
 *
 * The life of an update: a deploy changes sw.js, the browser installs the new worker, and it WAITS
 * (app/sw.ts has `skipWaiting: false`) so that no open page is switched to new files under the
 * user's hands. `updateReady` becomes true; the user clicks Refresh; `applyUpdate` sends SKIP_WAITING,
 * the new worker takes over (`controlling`), and the page loads once, so it runs the new files.
 *
 * - The one reload is the only reload in the app, and only the user's click causes it (a
 *   deliberate exception to "never reload the page": new files cannot be loaded any other way).
 * - Another tab may apply the update. This tab then keeps running old files under the new worker,
 *   so it is offered a Refresh too (`updateReady`, with no waiting worker left to skip).
 * - A first install is not an update: the first time a worker takes control of a tab that had no
 *   worker is the install itself, so nothing shows. Whether a worker existed when the tab loaded is
 *   what tells them apart: Serwist's `isUpdate` is false for a tab opened before the first install,
 *   and that tab must still reload when the user clicks Refresh.
 * - Without a worker (`pnpm dev`, or a browser with no support) `serwist` is null and nothing happens.
 */
export function useUpdateAvailable({
  reload = () => window.location.reload(),
}: Options = {}) {
  const { serwist } = useSerwist();

  // A new version is installed and waiting for the go-ahead.
  const [waiting, setWaiting] = useState(false);
  // A new version already controls this tab (applied from another tab): only the reload is left.
  const [takenOver, setTakenOver] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);

  // Latest values for the event handlers, which must not be re-attached on every change.
  const reloadRef = useRef(reload);
  const applyingRef = useRef(false);
  const reloadedRef = useRef(false);
  // A worker existed when this tab loaded, so a later takeover is an update, not the first install.
  const hadWorkerRef = useRef(false);
  useEffect(() => {
    reloadRef.current = reload;
  });

  const reloadOnce = useCallback(() => {
    if (reloadedRef.current) return;
    reloadedRef.current = true;
    reloadRef.current();
  }, []);

  // Listen for a waiting version and for a version taking over.
  useEffect(() => {
    if (!serwist) return;

    const onWaiting = () => {
      setWaiting(true);
      setDismissed(false);
    };
    // Did a worker already exist when this tab loaded? (Serwist's own `isUpdate` says only whether one
    // CONTROLLED the tab at that moment, which is false for a tab opened before the first install, or
    // after a hard reload: both are tabs that will see real updates later.)
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      hadWorkerRef.current = true;
    }
    const onControlling = (event: { isUpdate?: boolean }) => {
      // This tab asked for the update: load the new files now, whatever the tab's history. (Checking
      // `isUpdate` first left a tab opened before the first install on its old files for ever.)
      if (applyingRef.current) {
        reloadOnce();
        return;
      }
      // The first time a worker takes control of a tab that had none is the first install: not an update.
      if (!event.isUpdate && !hadWorkerRef.current) {
        hadWorkerRef.current = true;
        return;
      }
      // A new version took over without this tab asking (another tab applied it, or the browser did).
      setTakenOver(true);
      setDismissed(false);
    };
    serwist.addEventListener("waiting", onWaiting);
    serwist.addEventListener("controlling", onControlling);

    // A version may already be waiting if this page opened after the browser installed it; the
    // event can have fired before we listened.
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .getRegistration()
        .then((registration) => {
          // A worker that is active but does not control this tab (a hard reload) still counts.
          if (registration?.active) hadWorkerRef.current = true;
          if (registration?.waiting && navigator.serviceWorker.controller) {
            onWaiting();
          }
        })
        .catch(() => undefined);
    }

    return () => {
      serwist.removeEventListener("waiting", onWaiting);
      serwist.removeEventListener("controlling", onControlling);
    };
  }, [serwist, reloadOnce]);

  // Ask for a new version now and then: a tab left open for days never navigates, and a browser
  // only looks for a new sw.js when it navigates (or about once a day).
  useEffect(() => {
    if (!serwist) return;
    const check = () => {
      if (navigator.onLine === false) return;
      void serwist.update().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, UPDATE_CHECK_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [serwist]);

  const applyUpdate = useCallback(() => {
    if (!serwist || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    if (takenOver) {
      // Nothing left to wait for: the new version already controls this tab.
      reloadOnce();
      return;
    }
    serwist.messageSkipWaiting();
    // If the new version never takes over (it vanished, a browser quirk), do not leave the button
    // spinning for ever.
    setTimeout(() => {
      if (reloadedRef.current) return;
      applyingRef.current = false;
      setApplying(false);
    }, APPLY_TIMEOUT_MS);
  }, [serwist, takenOver, reloadOnce]);

  const dismiss = useCallback(() => setDismissed(true), []);

  return {
    /** Show the prompt: a new version is ready (and the user has not said "Later" for this one). */
    updateReady: (waiting || takenOver) && !dismissed,
    /** Another tab already switched to the new version: the prompt says so. */
    takenOver,
    /** Refresh was clicked and the new version has not taken over yet. */
    isApplying: applying,
    applyUpdate,
    dismiss,
  };
}
