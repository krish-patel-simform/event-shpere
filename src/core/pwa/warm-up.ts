import { CACHE_NAMES, WARM_UP_DATA, WARM_UP_PAGES } from "./sw-routes";

/**
 * One request may take this long. The install must not hang for ever on a dead server, but the
 * first answer after a cold start is slow (measured: 25 s for the events list while the database
 * woke up), and a shorter limit would give up exactly then and save nothing. The page is not held
 * back meanwhile: only the worker's own "installed" step waits.
 */
export const WARM_UP_TIMEOUT_MS = 30_000;

type Deps = {
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
  openCache?: (name: string) => Promise<Pick<Cache, "put">>;
  timeoutSignal?: (ms: number) => AbortSignal;
};

/**
 * Fetches the top-level public pages and their first data and puts them in the same saved copies
 * the worker's rules use (public-pages and public-data), so they open offline even if the user never
 * visited them. Called while the worker installs, and again for every new version of the worker.
 *
 * It never throws and never blocks the install for long: no connection, a slow server or an error
 * answer for one address only means that address is not saved now (it is still saved the normal way
 * when the user opens it). Only a 200 answer is saved, like the worker's own rules.
 *
 * These are the SAME public addresses the pages ask for, so what is saved is what the page would
 * show; later visits refresh the copy (the worker asks the server first).
 */
export async function warmUpPublicLists({
  fetchFn = (url, init) => fetch(url, init),
  openCache = (name) => caches.open(name),
  timeoutSignal = (ms) => AbortSignal.timeout(ms),
}: Deps = {}): Promise<void> {
  const save = async (url: string, cacheName: string) => {
    try {
      const response = await fetchFn(url, {
        credentials: "same-origin",
        // Always from the SERVER, never from the browser's own HTTP cache: what is saved here
        // must be the newest data at install time, not a copy some earlier request left behind.
        cache: "reload",
        signal: timeoutSignal(WARM_UP_TIMEOUT_MS),
      });
      if (response.status !== 200) return;
      const cache = await openCache(cacheName);
      await cache.put(url, response);
    } catch {
      // Offline, slow or blocked: skip this one.
    }
  };

  await Promise.all([
    ...WARM_UP_PAGES.map((url) => save(url, CACHE_NAMES.publicPages)),
    ...WARM_UP_DATA.map((url) => save(url, CACHE_NAMES.publicData)),
  ]);
}
