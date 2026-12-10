// The service worker. `serwist build` (see serwist.config.mjs) bundles this file into
// public/sw.js and replaces self.__SW_MANIFEST with the list of files to precache.
// It runs in its own thread, outside the page: no `window`, no React, no cookies it can read.
// The tsconfig for this file is tsconfig.sw.json (worker types), not the app's tsconfig.json.

// Loads the worker types (ServiceWorkerGlobalScope) for this file wherever it is checked. The
// editor does not read tsconfig.sw.json for it (app/sw.ts is excluded from tsconfig.json), so it
// would otherwise check the file with the browser types and report `Cannot find name`.
/// <reference lib="webworker" />

import {
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Filled in at build time. Undefined if the file is not built with `serwist build`.
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  // The app's build files, stored while the worker installs, so the app shell opens offline.
  precacheEntries: self.__SW_MANIFEST,

  // A new version waits until the tabs of the old one are closed, so a page is never switched to
  // new files while it is in use. (Phase 7 adds a "New version available: Refresh" button.)
  skipWaiting: false,
  // The FIRST install controls the page that is already open, so offline works without a reload.
  clientsClaim: true,

  // The browser starts the network request for a page while this worker is still waking up.
  navigationPreload: true,

  // Phase 3 has one rule: page navigations go to the network. The point is the failure: with
  // no connection the request fails, and that failure is what triggers the fallback below.
  // Phase 4 replaces it with the real per-route caching rules (NetworkOnly routes stay first).
  runtimeCaching: [
    {
      matcher: ({ request }) => request.mode === "navigate",
      handler: new NetworkOnly(),
    },
  ],

  // A navigation that fails shows the precached /offline page instead of the browser's error.
  // It only applies to routes in `runtimeCaching`, which is why the rule above exists.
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
