import { CACHE_NAMES, isOfflinePagePath } from "./sw-routes";

/** One request may take this long: the activation must not hang on a slow server. */
export const REFRESH_TIMEOUT_MS = 15_000;

type Deps = {
  openCache?: () => Promise<Pick<Cache, "keys" | "put">>;
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutSignal?: (ms: number) => AbortSignal;
};

/**
 * Fetches every saved page again, so it points at the NEW version's files.
 *
 * Why: a saved page is HTML that names the build's script files by their hashed names. A new version
 * ships new names, and the old files are removed from the worker's own copies when it takes over. A
 * page saved by the old version would then ask for files that no longer exist and fail OFFLINE, until
 * the user opened that page online again (online, pages ask the server first and are replaced then).
 *
 * Deleting the saved pages would "fix" that by leaving the user with nothing offline, so they are
 * fetched again instead, from the server (`cache: "reload"`: never the browser's own HTTP cache).
 * A page that cannot be fetched now (no connection, an error answer) keeps its old copy: better a
 * page that may need a revisit than no page. Only a 200 replaces a copy.
 *
 * Runs when a new version of the worker ACTIVATES (app/sw.ts). On the very first install there is
 * nothing saved yet, so it does nothing. It never throws.
 */
export async function refreshSavedPages({
  openCache = () => caches.open(CACHE_NAMES.publicPages),
  fetchFn = (url, init) => fetch(url, init),
  timeoutSignal = (ms) => AbortSignal.timeout(ms),
}: Deps = {}): Promise<void> {
  try {
    const cache = await openCache();
    const saved = await cache.keys();
    await Promise.all(
      saved.map(async (request) => {
        try {
          const { pathname } = new URL(request.url);
          // Only pages the worker is allowed to save. Anything else in there is left as it is.
          if (!isOfflinePagePath(pathname)) return;
          const response = await fetchFn(request.url, {
            credentials: "same-origin",
            cache: "reload",
            signal: timeoutSignal(REFRESH_TIMEOUT_MS),
          });
          if (response.status !== 200) return;
          await cache.put(request, response);
        } catch {
          // This page keeps its old copy.
        }
      }),
    );
  } catch {
    // No Cache API, or blocked: nothing was saved by this browser anyway.
  }
}
