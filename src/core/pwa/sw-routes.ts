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

// GET routes that use `auth: "public"` (checked in the route handlers). NOT on this list, on
// purpose:
// - /api/events/[eventId]/sessions: the organizer's list (needs SESSION_MANAGE). The public
//   schedule is inside GET /api/events/slug/[slug] (its `sessions` array), so that is saved.
// - One speaker (/api/speakers/[slug]) and one venue with its halls (/api/venues/[id], .../halls):
//   only the TOP-LEVEL lists below are supported offline for these two areas.
//
// The speaker and venue lists: the route answers an admin with more from the same URL (inactive
// venues, hall counts that include inactive halls, each speaker's account state), and the worker
// cannot see who is signed in. So the route marks the admin's answer `Cache-Control: no-store`
// (viewerDependentHeaders) and the worker refuses to save a response with that mark
// (isSavableResponse): only the plain answer, the same for everyone, is ever saved. The logout
// reset of the saved lists (saved-public-lists.ts) stays as a second safety net.
const PUBLIC_DATA_PATHS: readonly RegExp[] = [
  /^\/api\/events$/, // the list (its filters are in the query string)
  /^\/api\/events\/slug\/[^/]+$/, // one event, with its scheduled sessions
  /^\/api\/events\/slug\/[^/]+\/sessions\/[^/]+$/, // one session
  /^\/api\/states$/,
  /^\/api\/speakers$/, // the list only (see the known limit above)
  /^\/api\/venues$/, // the list only (see the known limit above)
];

// Pages whose HTML is the SAME for everyone (it reads no cookie: the page is an empty shell and the
// browser fetches whatever is personal afterwards). NOT on this list: the rest of the signed-in
// pages (dashboard, payment history, organizer, admin...) and the checkout page. Speakers and
// venues: the top-level list pages only, not a single speaker or venue.
//
// /my-agenda, /my-tickets and /speaker/schedule are here although only a signed-in user can use
// them: saving their HTML saves nothing personal (a test fetches them as a guest and compares),
// and without the page the user's own agenda, tickets and schedule, which the app keeps on the
// device (see query-persistence.ts), could not be opened offline. Not /my-agenda/build: planning
// needs a connection.
const PUBLIC_PAGE_PATHS: readonly RegExp[] = [
  /^\/events$/,
  /^\/events\/[^/]+$/,
  /^\/events\/[^/]+\/sessions\/[^/]+$/,
  /^\/speakers$/,
  /^\/venues$/,
  /^\/my-agenda$/,
  /^\/my-tickets$/,
  /^\/speaker\/schedule$/,
  /^\/privacy$/,
  /^\/terms$/,
];

/**
 * The top-level public pages and the data each one asks for on its FIRST view. The worker saves
 * them while it installs (see app/sw.ts), so they open offline even if the user never visited them.
 * The data address must be EXACTLY what the page asks for (the saved copy is found by the full
 * address, query string included): a test (warm-up-urls.test.ts) builds the real request with the
 * real api services and compares, so a change to a page's first request fails there.
 */
export const WARM_UP_PAGES: readonly string[] = [
  "/events",
  "/venues",
  "/speakers",
];

export const WARM_UP_DATA: readonly string[] = [
  "/api/events?page=1&pageSize=10&when=upcoming&sort=soonest",
  "/api/venues?page=1&pageSize=10&status=active&sort=name",
  "/api/speakers?page=1&pageSize=10",
];

/**
 * May the worker keep this answer? Not when the server marked it `no-store`: that is how a route
 * says "this copy is for one viewer only" (an admin's view of a public list). Used by app/sw.ts.
 */
export function isSavableResponse(cacheControl: string | null): boolean {
  if (!cacheControl) return true;
  return !cacheControl
    .toLowerCase()
    .split(",")
    .some((directive) => directive.trim() === "no-store");
}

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
