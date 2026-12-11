// Chrome and Edge fire `beforeinstallprompt` ONCE, soon after the page loads, and only the page
// that catches it can later show the install dialog. If we waited for a React component to
// mount, the event could already be gone. So this plain module (no React) starts listening the
// moment it is imported, and React reads from it through useSyncExternalStore.

/** Not in TypeScript's DOM types: it is a Chromium-only event. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallSnapshot = {
  /** The saved browser event, or null when the browser has not offered installing (yet). */
  deferredPrompt: BeforeInstallPromptEvent | null;
  /** The app already runs as an installed app, or was just installed. */
  isInstalled: boolean;
  /** iPhone or iPad: no install event exists there, the user has to add it by hand. */
  isIos: boolean;
};

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

/** What the server (and the first render while React hydrates) sees: nothing to install. */
export const SERVER_INSTALL_SNAPSHOT: InstallSnapshot = {
  deferredPrompt: null,
  isInstalled: false,
  isIos: false,
};

const STANDALONE_QUERY = "(display-mode: standalone)";

/** Opened from the home screen or as an installed window instead of a browser tab. */
function isStandalone(win: Window): boolean {
  const matches = win.matchMedia?.(STANDALONE_QUERY).matches ?? false;
  // iOS Safari has its own flag, because it did not support the media query for a long time.
  const iosFlag = (win.navigator as Navigator & { standalone?: boolean })
    .standalone;
  return matches || iosFlag === true;
}

function isIosDevice(nav: Navigator): boolean {
  if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
  // Newer iPads say they are a Mac. A real Mac has no touch screen, an iPad does.
  return nav.platform === "MacIntel" && nav.maxTouchPoints > 1;
}

export function createInstallPromptStore(win: Window) {
  let snapshot: InstallSnapshot = {
    deferredPrompt: null,
    isInstalled: isStandalone(win),
    isIos: isIosDevice(win.navigator),
  };
  const listeners = new Set<() => void>();

  // A new object on every change: useSyncExternalStore compares snapshots by reference.
  function update(patch: Partial<InstallSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  }

  const onBeforeInstallPrompt = (event: Event) => {
    // Stops the browser's own mini-bar, so our button is the one way to install.
    event.preventDefault();
    update({ deferredPrompt: event as BeforeInstallPromptEvent });
  };
  const onAppInstalled = () =>
    update({ deferredPrompt: null, isInstalled: true });
  const onDisplayModeChange = () => update({ isInstalled: isStandalone(win) });

  win.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  win.addEventListener("appinstalled", onAppInstalled);
  const displayMode = win.matchMedia?.(STANDALONE_QUERY);
  displayMode?.addEventListener("change", onDisplayModeChange);

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,

    /** Opens the browser's install dialog. Must be called from a click. */
    async install(): Promise<InstallOutcome> {
      const event = snapshot.deferredPrompt;
      if (!event) return "unavailable";
      // A saved event can be used only once, so it is dropped before it is used.
      update({ deferredPrompt: null });
      try {
        await event.prompt();
        return (await event.userChoice).outcome;
      } catch {
        return "unavailable";
      }
    },

    /** Stops listening. The shared instance never needs it; tests do. */
    dispose() {
      win.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      win.removeEventListener("appinstalled", onAppInstalled);
      displayMode?.removeEventListener("change", onDisplayModeChange);
      listeners.clear();
    },
  };
}

export type InstallPromptStore = ReturnType<typeof createInstallPromptStore>;

/** The one store the app uses. Null on the server, where there is no window. */
export const installPromptStore: InstallPromptStore | null =
  typeof window === "undefined" ? null : createInstallPromptStore(window);
