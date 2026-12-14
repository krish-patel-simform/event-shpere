import { isOfflinePagePath } from "./sw-routes";

/**
 * Asks the service worker to save this page for offline use.
 *
 * Why it is needed: most visits in this app are link clicks inside the app, which load only the
 * page's DATA, never the page as a document, so the worker never sees a page to save. The page
 * therefore tells the worker about itself. Serwist's own version of this (`cacheOnNavigation`) is
 * switched off in ServiceWorkerProvider because it saves EVERY page, signed-in ones too. This one
 * only sends pages on the public allow-list (isOfflinePagePath).
 */
export function savePageForOffline(pathname: string): void {
  if (!isOfflinePagePath(pathname)) return;
  // Offline there is nothing to fetch, and the page would be saved as an error.
  if (!navigator.onLine) return;
  if (!("serviceWorker" in navigator)) return;

  // `controller` is null until a worker controls this page (the first visit, or in `pnpm dev`).
  navigator.serviceWorker.controller?.postMessage({
    // The message Serwist's worker listens for: it fetches the URLs through our rules in sw.ts.
    type: "CACHE_URLS",
    payload: { urlsToCache: [pathname] },
  });
}
