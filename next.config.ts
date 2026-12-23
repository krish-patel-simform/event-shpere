import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The CMS host: its pictures load as plain <img> and the browser may call it. Same default as
// STRAPI_URL in src/config/env.ts (that file is server-only, so it is not imported here).
const strapiOrigin = new URL(process.env.STRAPI_URL ?? "http://localhost:1337")
  .origin;

// Cloudinary serves profile photos (and, in production, the images Strapi stores). Images are
// allowed only from OUR cloud: https://res.cloudinary.com/<cloud name>/. The name is public (it is
// in every image URL), but it goes into a header, so only letters, digits, "-" and "_" are
// accepted; anything else (or no name) falls back to the whole host. Read from process.env like
// STRAPI_URL above: src/config/env.ts is server-only and is not imported here.
const cloudinaryName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "";
const cloudinaryImages = /^[A-Za-z0-9_-]+$/.test(cloudinaryName)
  ? `https://res.cloudinary.com/${cloudinaryName}/`
  : "https://res.cloudinary.com";

// Report-only for now: the browser logs what it WOULD block, and blocks nothing. Read the
// "Content Security Policy" messages in the browser console on every page, add the hosts that
// are missing (Sentry, Stripe once they are installed), then rename the header
// below to "Content-Security-Policy" to enforce it.
// 'unsafe-inline' scripts: needed for the inline theme script in app/layout.tsx. A nonce would
// remove it, but nonces need dynamic rendering, which cacheComponents avoids.
const contentSecurityPolicy = [
  "default-src 'self'",
  // 'wasm-unsafe-eval': the QR scanner compiles a WebAssembly decoder (served from /vendor/zxing).
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Cloudinary: profile photos, and (in production) the images Strapi stores in Cloudinary.
  `img-src 'self' blob: data: ${strapiOrigin} ${cloudinaryImages}`,
  `connect-src 'self' ${strapiOrigin}${isDev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  // Trust the declared file type; never guess it from the content.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Never shown inside another site's iframe. Needed next to frame-ancestors, which a
  // report-only CSP ignores.
  { key: "X-Frame-Options", value: "DENY" },
  // Other sites only get the origin, never the path or query. The pages whose URL carries a
  // token (verify-email, set-password, reset-password) send no referrer at all, set in their
  // metadata.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // HTTPS only for a year. No includeSubDomains or preload: both are hard to undo.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

// Link-preview crawlers do not run JavaScript, so the Open Graph tags of an event page (made by
// generateMetadata) must be in the <head> of the first HTML they get. For an ordinary browser
// Next streams those tags in after the page (faster); for the user agents below it WAITS for them
// and sends them in the <head>. Setting this option REPLACES Next's built-in list, so the first
// line is a copy of that list (next 16.4.6, shared/lib/router/utils/html-bots): re-check it after
// a Next upgrade. The second line adds the preview bots it does not have, and curl/wget so the
// tags can be checked from a terminal: curl -s http://localhost:3000/events/<slug> | grep og:
const htmlLimitedBots = new RegExp(
  [
    "[\\w-]+-Google|Google-[\\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight",
    "TelegramBot|Pinterest|Mastodon|Viber|Signal|Embedly|Iframely|opengraph|curl|Wget",
  ].join("|"),
  "i",
);

const nextConfig: NextConfig = {
  /* config options here */
  htmlLimitedBots,
  // Do not tell everyone which framework this is (the X-Powered-By header).
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // The service worker file must never be served from a cache (the browser's or a CDN's):
        // otherwise a fix or a new version would not reach users for hours. `no-cache` means
        // "ask the server every time" and costs one small revalidation request.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
