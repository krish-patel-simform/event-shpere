// Read by `serwist build` (see the "build" script in package.json), which runs AFTER `next build`:
// it bundles app/sw.ts into public/sw.js and injects the list of files to precache into it.
// This "configurator mode" works with Turbopack; the other Serwist setups need webpack, or a
// route handler with `dynamic`/`revalidate`, which Cache Components does not allow.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { serwist } from "@serwist/next/config";

// Next's id for this build. It changes with every build, so the precached /offline page is
// replaced when the app is deployed again. (Files under .next/static have a hash in their name
// instead, so they need no revision.)
function buildId() {
  try {
    return readFileSync(".next/BUILD_ID", "utf8").trim();
  } catch {
    return randomUUID();
  }
}

const revision = buildId();

export default await serwist({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",

  // The default would precache every prerendered page, including the signed-in ones. A cache is
  // shared by whoever uses the browser, so nothing personal may be precached.
  precachePrerendered: false,

  // Written out on purpose. The default is `public/**/*`, which would also download the 900 KB
  // QR decoder (public/vendor) for every visitor, and it has no fonts (woff2).
  // Only the app's own hashed build files and the app icons.
  globPatterns: [
    ".next/static/**/*.{js,css,woff,woff2,ico,png,jpg,jpeg,svg,webp,avif}",
    "public/icons/**/*.png",
  ],

  // Pages are not part of the build output (those are the hashed files above), so they are added by
  // hand. Each is downloaded when the worker installs, and replaced when the app is built again.
  additionalPrecacheEntries: [
    // The page shown when a navigation fails offline.
    { url: "/offline", revision },
    // The legal pages. Static, small, and outside the signed-in shell (no "who is logged in?"
    // request, which cannot be answered offline), so they work offline even if the user never
    // opened them. Event pages are NOT here: there is one per event, so they are saved when visited.
    // Served from this precache, they are not "ask the server first" like other public pages: a
    // new version of the text arrives when the new worker is installed.
    { url: "/terms", revision },
    { url: "/privacy", revision },
  ],
});
