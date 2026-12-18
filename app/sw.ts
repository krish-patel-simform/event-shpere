// The service worker. `serwist build` (see serwist.config.mjs) bundles this file into
// public/sw.js and replaces self.__SW_MANIFEST with the list of files to precache.
// It runs in its own thread, outside the page: no `window`, no React, no cookies it can read.
// The tsconfig for this file is tsconfig.sw.json (worker types), not the app's tsconfig.json.

// Loads the worker types (ServiceWorkerGlobalScope) for this file wherever it is checked. The
// editor does not read tsconfig.sw.json for it (app/sw.ts is excluded from tsconfig.json), so it
// would otherwise check the file with the browser types and report `Cannot find name`.
/// <reference lib="webworker" />

import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type RouteMatchCallbackOptions,
  type SerwistGlobalConfig,
} from "serwist";
// A relative path on purpose: the worker is bundled apart from the app, so it does not rely on
// the "@/" alias. The rules themselves (what may be saved, and why) are in sw-routes.ts.
import {
  CACHE_NAMES,
  getCachePolicy,
  isSavableResponse,
  type CachePolicy,
} from "../src/core/pwa/sw-routes";
import {
  clickTargetPath,
  GENERIC_PUSH_PAYLOAD,
  parsePushPayload,
  pushNotificationOptions,
} from "../src/core/pwa/push-payload";
import { refreshSavedPages } from "../src/core/pwa/refresh-saved-pages";
import { warmUpPublicLists } from "../src/core/pwa/warm-up";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Filled in at build time. Undefined if the file is not built with `serwist build`.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const DAY = 24 * 60 * 60;

/** Only a successful answer (200) is saved: a 404 or a server error must never replace good data. */
const saveOnlyOk = () => new CacheableResponsePlugin({ statuses: [200] });

// "Ask the server first, use the last saved copy if it does not answer within 3 seconds or there
// is no connection." Used for event data and for public pages, so that online you always see
// current prices and seats left, and offline you see what you last saw.
// Pages are NOT "show the saved copy first": after a new deploy the saved page would point at
// old build files that no longer exist, and would break once.
const publicPages = new NetworkFirst({
  cacheName: CACHE_NAMES.publicPages,
  networkTimeoutSeconds: 3,
  plugins: [
    saveOnlyOk(),
    // At most 30 pages, none older than a week. Each strategy needs its own ExpirationPlugin.
    new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 7 * DAY }),
  ],
});

const publicData = new NetworkFirst({
  cacheName: CACHE_NAMES.publicData,
  networkTimeoutSeconds: 3,
  plugins: [
    saveOnlyOk(),
    // A response the server marked `no-store` is one viewer's copy (an admin's speaker or venue
    // list): returning null means "do not save it".
    {
      cacheWillUpdate: async ({ response }) =>
        isSavableResponse(response.headers.get("Cache-Control"))
          ? response
          : null,
    },
    new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 7 * DAY }),
  ],
});

// "Look in the saved copies first." For files that do not change: the app's build files have a
// hash in their name (these are the ones the precache did not already hold), and images.
const staticAssets = new CacheFirst({
  cacheName: CACHE_NAMES.staticAssets,
  plugins: [
    saveOnlyOk(),
    new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 30 * DAY }),
  ],
});

const images = new CacheFirst({
  cacheName: CACHE_NAMES.images,
  plugins: [
    saveOnlyOk(),
    new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * DAY }),
  ],
});

/** Asks the rule list (sw-routes.ts) what is allowed for this request. */
function policyOf({
  request,
  url,
  sameOrigin,
}: RouteMatchCallbackOptions): CachePolicy {
  return getCachePolicy({
    url,
    method: request.method,
    isSameOrigin: sameOrigin,
    destination: request.destination,
    hasRscHeader: request.headers.has("RSC"),
  });
}

const when = (policy: CachePolicy) => (options: RouteMatchCallbackOptions) =>
  policyOf(options) === policy;

const serwist = new Serwist({
  // The app's build files, stored while the worker installs, so the app shell opens offline.
  precacheEntries: self.__SW_MANIFEST,

  // A new version waits until the tabs of the old one are closed, so a page is never switched to
  // new files while it is in use. UpdatePrompt (core/pwa) offers "Refresh", which sends the
  // SKIP_WAITING message Serwist listens for.
  skipWaiting: false,
  // The FIRST install controls the page that is already open, so offline works without a reload.
  clientsClaim: true,

  // The browser starts the network request for a page while this worker is still waking up.
  navigationPreload: true,

  // Each request is decided by getCachePolicy (deny by default). A request that matches no rule
  // below is not touched by the worker: the browser sends it to the network as usual. That covers
  // the API (auth, me, admin, organizer, polls, payments...), every write, and page-data requests.
  runtimeCaching: [
    { matcher: when("public-pages"), handler: publicPages },
    { matcher: when("public-data"), handler: publicData },
    { matcher: when("static-assets"), handler: staticAssets },
    { matcher: when("images"), handler: images },

    // Last: every OTHER page navigation (signed-in pages, checkout...) goes to the network and is
    // never saved. The rule exists for its failure: offline, the request fails, and that failure
    // is what triggers the /offline fallback below.
    {
      matcher: ({ request }) => request.mode === "navigate",
      handler: new NetworkOnly(),
    },
  ],

  // A page that cannot be loaded, and has no saved copy, shows the precached /offline page.
  // It only applies to routes in `runtimeCaching`.
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

// While the worker installs (the first visit, and every new version), also save the three public
// list pages (events, venues, speakers) and their first data, so they open offline even if the
// user never visited them. `waitUntil` keeps the install open until this is done; it never fails
// and gives up on a slow server (see warm-up.ts).
self.addEventListener("install", (event) => {
  event.waitUntil(warmUpPublicLists());
});

// When a NEW version takes over, the pages saved by the old one still name the old version's script
// files, which are removed with its precache. Fetch them again so they work offline with the new
// files (see refresh-saved-pages.ts). On the first install nothing is saved, so this does nothing.
self.addEventListener("activate", (event) => {
  event.waitUntil(refreshSavedPages());
});

// ---- Web Push (notifications when no tab is open) -----------------------------------------------
// The server sends an encrypted message through the browser's push service; the browser wakes this
// worker with it. What to show and where a click goes is decided in push-payload.ts (checked and
// unit-tested); the worker only connects it to the two events.

/** The message of a push event, or null when there is none or it is not JSON. */
function readPushMessage(event: PushEvent): unknown {
  try {
    return event.data ? event.data.json() : null;
  } catch {
    return null;
  }
}

self.addEventListener("push", (event) => {
  // Always shows something: a message that cannot be read shows the generic notice (browsers
  // expect a visible notification for every push).
  const payload =
    parsePushPayload(readPushMessage(event)) ?? GENERIC_PUSH_PAYLOAD;
  const { title, options } = pushNotificationOptions(
    payload,
    self.location.origin,
  );
  // waitUntil keeps the worker alive until the notification is on screen.
  event.waitUntil(self.registration.showNotification(title, options));
});

/**
 * Brings the person to `path`: a window that is already on that page is focused; otherwise a NEW
 * window opens. An open tab is never navigated away from what it shows (it could be a checkout or a
 * half-filled form).
 */
async function openOrFocusPage(path: string): Promise<void> {
  const target = new URL(path, self.location.origin).href;
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  const open = windows.find((client) => client.url === target);
  if (open) {
    await open.focus();
    return;
  }
  await self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // The link was checked when the notification was made; it is checked once more before opening.
  const path = clickTargetPath(event.notification.data, self.location.origin);
  event.waitUntil(openOrFocusPage(path));
});
