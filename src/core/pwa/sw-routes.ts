// What the service worker may save, as plain code with no browser and no Serwist, so that every
// rule can be unit-tested. app/sw.ts turns each policy into a Serwist strategy.
//
// The rule behind everything: DENY BY DEFAULT. A request is never saved unless it is on one of
// the short allow-lists below. A cache is shared by whoever uses the browser, so a URL may only
// be saved when it returns the SAME data for every viewer.

export type CachePolicy =
  /** Never saved. Always asks the server, and fails when offline. */
  | "network-only"
  /** The app's own build files: they never change, so look in the saved copies first. */
  | "static-assets"
  /** Images from our own origin: they rarely change. Look in the saved copies first. */
  | "images"
  /** Public event data: ask the server first, use the last saved copy if it does not answer. */
  | "public-data"
  /** Public pages: same as public-data (see app/sw.ts for why not "show the old copy first"). */
  | "public-pages";

/**
 * Cache names carry a version. Bump it when the shape of what is saved changes (a changed API
 * response, a changed page), so old copies are not read by new code: they would fail the Zod
 * parse and show an error instead of data.
 */
export const CACHE_NAMES = {
  staticAssets: "static-assets-v1",
  images: "images-v1",
  publicData: "public-data-v1",
  publicPages: "public-pages-v1",
} as const;

// GET routes that use `auth: "public"` and return the same data for everyone (checked in the
// route handlers). NOT on this list, on purpose:
// - /api/events/[eventId]/sessions: the organizer's list (needs SESSION_MANAGE). The public
//   schedule is inside GET /api/events/slug/[slug] (its `sessions` array), so that is saved.
// - /api/speakers and /api/venues: an admin gets more rows (inactive venues and halls) from the
//   same URL, so a saved copy could show an admin's list to the next person on that browser.
const PUBLIC_DATA_PATHS: readonly RegExp[] = [
  /^\/api\/events$/, // the list (its filters are in the query string)
  /^\/api\/events\/slug\/[^/]+$/, // one event, with its scheduled sessions
  /^\/api\/events\/slug\/[^/]+\/sessions\/[^/]+$/, // one session
  /^\/api\/states$/,
];

// Pages anyone can open. NOT on this list: everything for signed-in users (dashboard, my
// tickets, payment history, organizer, admin...) and the checkout page.
const PUBLIC_PAGE_PATHS: readonly RegExp[] = [
  /^\/events$/,
  /^\/events\/[^/]+$/,
  /^\/events\/[^/]+\/sessions\/[^/]+$/,
  /^\/privacy$/,
  /^\/terms$/,
];

function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

/** Is this a public page that may be saved for offline use? Also used by the page itself. */
export function isOfflinePagePath(pathname: string): boolean {
  const path = withoutTrailingSlash(pathname);
  return PUBLIC_PAGE_PATHS.some((pattern) => pattern.test(path));
}

export type RequestFacts = {
  url: URL;
  method: string;
  /** The request goes to the same site as the app (not the CMS or another host). */
  isSameOrigin: boolean;
  /** "image", "document", ... (request.destination). */
  destination: string;
  /** Next.js sends `RSC: 1` when it asks for a page's data instead of the page itself. */
  hasRscHeader: boolean;
};

/** The one decision: what may the service worker do with this request? */
export function getCachePolicy(request: RequestFacts): CachePolicy {
  const { url, method, isSameOrigin, destination, hasRscHeader } = request;
  const path = withoutTrailingSlash(url.pathname);

  // 1. Anything that changes data (POST, PUT, PATCH, DELETE): it must fail visibly when offline.
  if (method !== "GET") return "network-only";

  // 2. Other sites. Images from the CMS host are plain <img> tags, so the browser hides their
  //    status: a failed image could be saved as a success and kept for weeks. Not saved.
  if (!isSameOrigin) return "network-only";

  // 3. The app's own build files (their names contain a hash, so they never change).
  if (path.startsWith("/_next/static/")) return "static-assets";

  // 4. The API: only the short allow-list. Everything else (auth, me, admin, organizer, polls,
  //    payments, registrations, check-ins...) is personal, live or role-dependent.
  if (path === "/api" || path.startsWith("/api/")) {
    return PUBLIC_DATA_PATHS.some((pattern) => pattern.test(path))
      ? "public-data"
      : "network-only";
  }

  // 5. Images from our own origin.
  if (destination === "image") return "images";

  // 6. Page DATA requests (Next asks for these when you click a link inside the app). Not the
  //    page itself, and not saved.
  if (hasRscHeader || url.searchParams.has("_rsc")) return "network-only";

  // 7. Public pages.
  if (isOfflinePagePath(path)) return "public-pages";

  // 8. Everything else, signed-in pages included.
  return "network-only";
}
