import { CACHE_NAMES, WARM_UP_DATA } from "./sw-routes";

// The speaker and venue lists the worker saves are the SAME address for everyone, but the server
// answers an admin with more (inactive venues, each speaker's account state). The worker cannot see
// who is signed in, so a copy saved while an admin was signed in could be shown, offline, to the next
// person on this browser (the known limit written in sw-routes.ts). When a session ends, those two
// lists are therefore thrown away and saved again as a guest.

const LIST_PATHS = new Set(["/api/speakers", "/api/venues"]);

type Deps = {
  openCache?: () => Promise<Pick<Cache, "keys" | "delete">>;
  fetchFn?: (url: string, init: RequestInit) => Promise<Response>;
};

/**
 * Deletes every saved speaker and venue list (any search or page), then asks for the first page of
 * each again. That request goes through the worker like any other, which saves the answer: the
 * session is already over, so it is the guest's answer.
 *
 * Never throws and never has to be waited for: with no connection the lists are simply gone until
 * the next visit saves them again (a copy for a guest is rebuilt by the next worker install too).
 */
export async function resetSavedPublicLists({
  openCache = () => caches.open(CACHE_NAMES.publicData),
  fetchFn = (url, init) => fetch(url, init),
}: Deps = {}): Promise<void> {
  try {
    const cache = await openCache();
    for (const request of await cache.keys()) {
      if (LIST_PATHS.has(new URL(request.url).pathname)) {
        await cache.delete(request);
      }
    }
  } catch {
    // No Cache API, or blocked: nothing was saved by this browser anyway.
    return;
  }

  const lists = WARM_UP_DATA.filter((url) =>
    LIST_PATHS.has(new URL(url, "https://same.origin").pathname),
  );
  await Promise.all(
    lists.map((url) =>
      fetchFn(url, { credentials: "same-origin", cache: "reload" }).catch(
        () => undefined,
      ),
    ),
  );
}
