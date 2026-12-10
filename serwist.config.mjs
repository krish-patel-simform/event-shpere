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

  // Not part of the build output, so added by hand: the page shown when a navigation fails offline.
  additionalPrecacheEntries: [{ url: "/offline", revision: buildId() }],
});
