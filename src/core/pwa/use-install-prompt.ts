import { useSyncExternalStore } from "react";
import {
  installPromptStore,
  SERVER_INSTALL_SNAPSHOT,
  type InstallOutcome,
  type InstallPromptStore,
} from "./install-prompt-store";

/**
 * What the install button should do:
 * - `hidden`: already installed, or this browser cannot install (for example Firefox on desktop)
 * - `prompt`: Chrome / Edge / Android: one click opens the browser's install dialog
 * - `ios`: iPhone / iPad: show the "Add to Home Screen" steps
 */
export type InstallMode = "hidden" | "prompt" | "ios";

const noopSubscribe = () => () => {};
const getServerSnapshot = () => SERVER_INSTALL_SNAPSHOT;
const unavailable = async (): Promise<InstallOutcome> => "unavailable";

/** `store` is only passed by tests; the app uses the shared one. */
export function useInstallPrompt(
  store: InstallPromptStore | null = installPromptStore,
): { mode: InstallMode; install: () => Promise<InstallOutcome> } {
  // During hydration React uses getServerSnapshot, so the first client render matches the
  // server HTML (no button) and the real state follows right after.
  const snapshot = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.getSnapshot : getServerSnapshot,
    getServerSnapshot,
  );

  let mode: InstallMode = "hidden";
  if (!snapshot.isInstalled) {
    if (snapshot.deferredPrompt) mode = "prompt";
    else if (snapshot.isIos) mode = "ios";
  }

  return { mode, install: store ? store.install : unavailable };
}
