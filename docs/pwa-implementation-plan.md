# EventSphere PWA + Offline: Implementation Plan

This is the **build plan**: what we make, in which order, and what we can and cannot promise offline.
The concepts behind each step are explained in [pwa-learning-guide.md](pwa-learning-guide.md)
(read the matching topic before each phase). Requirements: `PWA-1` to `PWA-5`, `ERR-3`
(see [requirements-catalog.md](requirements-catalog.md)), plus two proposed IDs, `PWA-6` and `PWA-7`.

Push notifications are **not** part of this plan (they are Block C in the learning guide). They
need the service worker from Phase 3, so they can follow later.

---

## Progress tracker

**Rule:** when a phase starts, set it to `In progress`; when its "Done when" checks pass, set it to
`Done` with the date, and note anything that was changed or skipped in that phase's "As built"
list. This table is the one place to see what is finished and what is running.

| Phase | Name                                 | Requirements | Status          | Date       |
| ----- | ------------------------------------ | ------------ | --------------- | ---------- |
| 1     | Manifest and icons                   | PWA-1        | **Done**        | 2026-12-09 |
| 2     | Install experience                   | PWA-1, PWA-6 | **In progress** | 2026-12-09 |
| 3     | Service worker foundation            | PWA-3        | **Done**        | 2026-12-10 |
| 4     | Runtime caching rules                | PWA-3, 4, 5  | **Done**        | 2026-12-10 |
| 5     | Offline experience                   | PWA-2, ERR-3 | **Done**        | 2026-12-10 |
| 6     | Personal offline data, logout safety | PWA-4, PWA-2 | **In progress** | 2026-12-11 |
| 7     | Updates                              | PWA-7        | **Done**        | 2026-12-11 |
| 8     | Test, audit, document                | all          | Todo            |            |

Statuses: `Todo` · `In progress` · `Done` · `Blocked` (write the reason in the phase section).

---

## 1. Where we start (checked 2026-12-09)

| Area            | Today                                                                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest, icons | None. `public/` has only the Next.js starter SVGs; `app/favicon.ico` exists.                                                                    |
| Service worker  | None. Serwist is not installed.                                                                                                                 |
| Offline UI      | No banner, no offline page, no `error.tsx` / `loading.tsx`.                                                                                     |
| Data fetching   | React Query + axios ([base-api.service.ts](../src/core/api-client/base-api.service.ts)); pages are mostly client components that call `/api/*`. |
| Auth            | Access + refresh tokens in httpOnly cookies. The signed-in shell is `app/(app)/layout.tsx`.                                                     |
| Routes          | In `app/` at the project root (not `src/app/`). `proxy.ts` only rate-limits `/api/*`.                                                           |
| QR              | `qrcode.react` draws the ticket QR in the browser; the scanner decodes with a local WASM file in `public/vendor/zxing/`.                        |
| Next config     | `cacheComponents: true`, `partialPrefetching: true`, CSP is **report-only** in [next.config.ts](../next.config.ts).                             |

**Why this matters:** because pages fetch their data from `/api/*` after loading, an offline page
shell is not enough. The **API responses** must also be available offline, and only for data that
is safe to keep (see section 3).

---

## 2. What we can and cannot provide offline

The rule behind every row: **read what the user already saw = yes; anything live, secure, or that
changes server state = no.**

### 2.1 Works offline (what we will build)

| Feature                                                         | Condition                            | Req          | How                                               |
| --------------------------------------------------------------- | ------------------------------------ | ------------ | ------------------------------------------------- |
| Install the app (home screen / desktop window)                  | Production build over HTTPS          | PWA-1        | Manifest + icons                                  |
| App shell: layout, CSS, JS, fonts, icons                        | After the first online visit         | PWA-3        | Precache + CacheFirst                             |
| Event pages the user already opened (`/events/[slug]`)          | Opened at least once                 | PWA-5        | StaleWhileRevalidate                              |
| Event list, filtered lists they browsed                         | Viewed at least once                 | PWA-5        | NetworkFirst, short timeout                       |
| Event schedule (inside the public event data) and session pages | Viewed at least once                 | PWA-4, PWA-5 | NetworkFirst with cache fallback                  |
| Images from our own origin (CMS images: see Phase 4)            | Viewed at least once                 | PWA-3        | CacheFirst with expiry                            |
| **My agenda** (read-only)                                       | Signed-in user, viewed before        | PWA-4        | Per-user storage, cleared on logout (decision D1) |
| **My tickets + QR code** (show at the door)                     | Signed-in user, ticket viewed before | PWA-2        | Same; `qrcode.react` draws the QR with no network |
| Privacy and Terms pages                                         | Viewed at least once                 | PWA-5        | StaleWhileRevalidate                              |
| "You're offline" banner, offline page, recently viewed list     | Always                               | PWA-2, ERR-3 | `useOnlineStatus`, `OfflineBanner`, `/offline`    |
| Buttons that need the server are disabled with a reason         | Always                               | ERR-3        | Same hook                                         |
| Automatic refresh when the connection returns                   | Always                               | ERR-3        | React Query `refetchOnReconnect`                  |
| "Update available" prompt                                       | After a new deploy                   | PWA-7        | Service worker update flow                        |

A page the user **never opened** is not available offline. It shows the offline page instead of a
browser error. This is the honest limit of "previously viewed" (PWA-5).

### 2.2 Does NOT work offline (and why)

| Feature                                                                                               | Why it cannot (or must not) work offline                                                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Log in, sign up, verify email / OTP, reset password                                                   | The server must check credentials and send email. Auth responses are never cached.                                                                                |
| Register for an event, book a session seat, cancel                                                    | Changes server state and seat counts. Two offline users could take the last seat.                                                                                 |
| Payments, checkout, saved cards, refunds                                                              | Stripe needs the network. Never cache or queue money actions.                                                                                                     |
| Receipts and payment history                                                                          | Financial data; we choose not to store it in a shared browser cache.                                                                                              |
| Voting and live poll results                                                                          | Live by nature; a stale result would be wrong. The vote is a write.                                                                                               |
| Real-time notifications (SSE) and push                                                                | A live connection cannot exist offline. (Notifications already loaded stay visible.)                                                                              |
| **Door check-in (scanning)**                                                                          | The camera and the QR decoder work offline, but verifying a ticket needs the server (duplicates, valid event, ticket status). We do **not** queue scans. See 2.3. |
| Attendee lists                                                                                        | Personal data of other people; live; organizer-only.                                                                                                              |
| Organizer / admin dashboards, earnings, payouts, revenue, platform fee, user and organizer management | Sensitive and live. Never cached.                                                                                                                                 |
| Creating or editing events, sessions, venues, halls; uploads                                          | Writes, and uploads need the network. We do not queue writes in this POC.                                                                                         |
| Profile and password changes, speaker profile edits                                                   | Writes; also sensitive.                                                                                                                                           |
| Google Calendar connect and sync                                                                      | OAuth redirect to Google.                                                                                                                                         |
| Anything the user never opened before                                                                 | Nothing was cached yet.                                                                                                                                           |
| Data that is fresh to the second (seats left, prices)                                                 | Cached copy may be old. We show "Last updated at ..." and refetch on reconnect.                                                                                   |

### 2.3 Honest limits to document

- **Check-in offline** is the most tempting write to queue. The project's check-in rule is "every
  scan gets an answer" (awaited, retryable, 429 per entry), and a queued scan cannot answer. Offline
  check-in with Background Sync is a **stretch goal after all mandatory requirements pass**, not
  part of this plan.
- **iOS Safari**: no install prompt (the user must use Share, then Add to Home Screen), and storage
  can be evicted. We show manual instructions and say so in the docs.
- **Stale after deploy**: a cached page may expect an older API shape. Zod will reject it, and the
  client treats that as "refresh needed" (see Phase 7).
- **Shared devices**: personal caches are cleared on logout (Phase 6). Public data may stay.
- **Speakers and venues are NOT available offline** (decided in Phase 4). The same URL returns more
  rows to an admin (inactive venues and halls), so a saved copy could show an admin's list to the
  next person on that browser. A backend change (one neutral response, admin data apart) would make
  them safe to save.
- **Event and speaker images come from the CMS host, a different origin.** The browser hides the
  status of such responses, so a failed image could be saved as a success and kept for weeks, and
  each one counts as very large against the storage quota. They are not saved; an offline event page
  shows no banner image. Fix, if wanted: serve images through our own origin, or send CORS headers
  from the CMS and set `crossOrigin` on the `<img>` tags.

---

## 3. Decisions we must make

| #      | Decision                                                        | Recommendation                                                                                                                                                                                                                                                            |
| ------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D1** | Where do **user-specific** offline data (agenda, tickets) live? | **React Query persistence in IndexedDB**, keyed by user id and cleared on logout. The service worker cannot read the httpOnly cookie, so it cannot know which user owns a cached response; the page can. The service worker then handles only **public** data and assets. |
| **D2** | Serwist package for Next 16 (Turbopack)                         | **Decided in Phase 3: configurator mode** (`@serwist/next` + `serwist build` after `next build`). `@serwist/turbopack` conflicts with `cacheComponents`. See Phase 3 "As built".                                                                                          |
| **D3** | Offline fallback route name                                     | `/offline` (plain route in `app/offline/page.tsx`). The learning guide suggested `/~offline`; verify the App Router accepts it, otherwise use `/offline`.                                                                                                                 |
| **D4** | Icon source                                                     | We need one square logo (SVG or 1024px PNG). Phase 1 generates 192, 512, maskable and apple-touch icons from it. If there is no logo yet, we make a simple placeholder.                                                                                                   |
| **D5** | Is `PWA-6` / `PWA-7` added to the catalog?                      | Yes (install prompt, update prompt). They are small and the spec grades "installable" and "offline" quality.                                                                                                                                                              |

---

## 4. How every phase works

Same loop for all phases (this is the mentor workflow from `CLAUDE.md`, made concrete):

1. **Explain first.** Before each file I write, one short paragraph: what the file is, which
   browser API it uses, and why it lives in that folder. Then I write the file.
2. **One step at a time.** One file or one edit per step, so every change is visible and
   understood. No bulk writes.
3. **Explain what I wrote.** After each file: field by field (or function by function), and what
   breaks if you change it. Comments in the code only where the _why_ is not obvious.
4. **How to see it work.** The DevTools panel, what you should see, and how it looks when broken.
5. **Verify.** `pnpm lint`, `pnpm typecheck`, relevant tests. Service worker phases are checked on
   `pnpm build && pnpm start` only (the worker is **disabled in `next dev`** on purpose).
6. **Close the phase.** Short walkthrough (requirement ID, files, decisions) and update the status
   in `docs/requirements-catalog.md`.

Mode (Learn or Build) is chosen **per phase**, and can be split per file.

---

## 5. Phases

```
Phase 1  Manifest + icons ───────── installable metadata
Phase 2  Install experience ─────── install button, iOS help
Phase 3  Service worker base ────── Serwist, register, precache, headers
Phase 4  Runtime caching rules ──── what is cached, how, and what never is
Phase 5  Offline UX ─────────────── hook, banner, /offline, disabled writes
Phase 6  Personal offline data ──── agenda + tickets, logout clearing
Phase 7  Updates ────────────────── "New version available"
Phase 8  Test, audit, document ──── Playwright offline, Lighthouse, docs
```

Phases 1 and 2 need no service worker. Phases 3 to 8 depend on Phase 3. Phase 5 can start as
soon as Phase 3 exists. Phase 6 needs 4 and 5.

---

### Phase 1: Web app manifest and icons (PWA-1)

**Goal:** the browser knows EventSphere is an app: its name, colors, icons, and how to open it.

**Concepts:** the Web App Manifest, `display: standalone`, maskable icons, `theme-color`.
Docs: [MDN Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest) ·
local `node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md` and the `manifest`
file-convention page (read before writing).

**Files**

| File                                      | Purpose                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `app/manifest.ts`                         | Typed manifest (`MetadataRoute.Manifest`); Next serves it at `/manifest.webmanifest` |
| `public/icons/icon-192.png`               | Standard icon, 192 x 192                                                             |
| `public/icons/icon-512.png`               | Standard icon, 512 x 512                                                             |
| `app/apple-icon.png`                      | 180 x 180, used by iOS "Add to Home Screen" (Next links it automatically)            |
| `src/core/pwa/pwa-colors.ts`              | The splash, theme and bar colors in one place (a manifest cannot read CSS variables) |
| `app/layout.tsx` (edit)                   | Add `viewport.themeColor` and `appleWebApp` metadata                                 |
| `src/core/pwa/__tests__/manifest.test.ts` | Manifest fields, icon files and sizes, iOS icon                                      |

**As built (status: done 2026-12-09)**

- Icons are **downloaded, not generated**: Icons8 "Calendar" (Fluency), 192, 512 and 180 px PNGs.
  Icons8's free license asks for a credit; it is in the comment in `app/manifest.ts`. Add it to the
  README or docs credits in Phase 8.
- `app/apple-icon.png` instead of `public/icons/apple-touch-icon.png`: the file name is a Next.js
  convention, so the `<link rel="apple-touch-icon">` tag is added for us.
- **No maskable icon yet.** The downloaded icons have a transparent background, and the calendar is
  too large for the Android crop circle. A maskable icon needs a full-bleed colored square. Optional
  later; it does not block installing.
- **No CSP change.** `default-src 'self'` already covers `manifest-src`, so the planned
  `next.config.ts` edit was not needed.
- **Known iOS limit:** the 180 px icon is transparent and iOS paints black behind transparency, so
  the home screen icon shows the blue calendar on a black tile. Fix later by replacing it with an
  opaque version (white background).
- iOS 16.4+ reads the manifest. Next also emits `mobile-web-app-capable`, not the older
  `apple-mobile-web-app-capable`; we have not tested on a real iPhone yet (Phase 8 manual matrix).

**What I will explain when I write `app/manifest.ts`** (field by field): `name` vs `short_name`,
`description`, `id`, `start_url` (and why it should stay a public page, not an authenticated one),
`scope`, `display: "standalone"`, `background_color` (splash screen), `theme_color` (browser bar),
`orientation`, `icons` with `purpose: "any"` vs `"maskable"`, and why the manifest is a function
instead of a static JSON file.

**Pitfalls:** missing 512 or maskable icon (Chrome will not offer install); `start_url` pointing to
a page that redirects; theme color that ignores dark mode (the app has a theme in `src/core/theme`,
so we read its tokens and do not invent colors).

**Done when:** DevTools, Application, Manifest shows no errors and lists all icons; Lighthouse
"Installable" manifest checks pass (the service worker check turns green in Phase 3).

---

### Phase 2: Install experience (PWA-1, proposed PWA-6)

**Goal:** the user can actually install it, on every browser we can reach.

**Concepts:** the `beforeinstallprompt` event (Chromium only), `display-mode: standalone` media
query to hide the button when already installed, iOS manual instructions.

**Files:** `src/core/pwa/InstallPrompt.tsx` (button + iOS help dialog) · a small hook
`src/core/pwa/use-install-prompt.ts` (captures the event) · mount point in the signed-in shell or
a menu item · `src/core/pwa/__tests__/`.

**Pitfalls:** calling `prompt()` without a user click; showing the button after install; assuming
iOS fires the event. **Done when:** on Chrome the button installs the app and then disappears; on
iOS Safari the instructions show.

**As built (code and tests done 2026-12-09; manual check still open)**

- `src/core/pwa/install-prompt-store.ts`: plain module that starts listening when imported, because
  Chrome fires `beforeinstallprompt` once and React may not have mounted yet. Holds the saved event,
  `isInstalled` and `isIos`. `install()` uses the saved event once. `createInstallPromptStore(win)`
  is a factory so tests get a fresh store; `installPromptStore` is the shared one (null on the server).
- `src/core/pwa/use-install-prompt.ts`: `useSyncExternalStore` over the store, returns
  `mode: "hidden" | "prompt" | "ios"` and `install()`. Hydration uses the server snapshot, so the
  first render matches the server HTML (no button) and there is no hydration mismatch.
- `src/core/pwa/InstallButton.tsx` (names differ from the plan's `InstallPrompt.tsx`): "Install app"
  button, icon only on phones; on iOS it opens a `Dialog` with the Share, Add to Home Screen, Add steps.
- Mounted in the top bar of `DashboardShell.tsx`, before the theme switch. Auth pages have no
  install button for now.
- Tests: store (event kept once, outcomes, installed detection, iPhone and iPad-as-Mac detection),
  hook (modes), button (hidden / prompt / iOS dialog). 147 tests pass with the dashboard suite.
- After a dismissed dialog the button stays hidden until Chrome offers installing again; the
  browser's own menu still works.
- **Manual checks still open (cannot be done from the terminal):**
  1. Chrome or Edge on `http://localhost:3000`: DevTools, Application, Manifest, "Installability"
     has no errors; the "Install app" button shows in the top bar; click opens the install dialog;
     after installing, the app window has no button.
  2. iOS Safari (real iPhone, or DevTools device mode with an iPhone user agent): the button opens
     the steps dialog.
  3. Firefox desktop: no button.

---

### Phase 3: Service worker foundation (PWA-3, enables PWA-2)

**Goal:** a service worker is registered in production, precaches the app shell, and is served
correctly. No clever caching yet.

**Concepts:** service worker lifecycle (install, activate, scope), precache, `skipWaiting` and
`clientsClaim`, navigation preload. Docs: [Serwist](https://serwist.pages.dev/docs) · learning guide
Topics 2 and 4. **First step of this phase: settle D2 by reading the Serwist docs.**

**Files**

| File                           | Purpose                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `package.json` (edit)          | Add the chosen Serwist packages                                                            |
| `next.config.ts` (edit)        | Serwist integration; `/sw.js` headers (`Cache-Control: no-cache`); CSP `worker-src 'self'` |
| `app/sw.ts`                    | Worker source: precache + empty runtime list + fallback                                    |
| `.gitignore` (edit)            | Ignore the generated `public/sw.js`                                                        |
| `src/core/pwa/register-sw.tsx` | Client component, registers the worker in **production only**                              |
| `app/layout.tsx` (edit)        | Mount the registration component                                                           |
| `app/offline/page.tsx`         | Minimal fallback page (the full version comes in Phase 5)                                  |

**Pitfalls:** testing in `next dev` (worker is off by design); `sw.js` cached by the CDN so users
are stuck on an old worker; precaching authenticated pages (we precache only static build files
and the public offline page); `cacheComponents` and partial prefetching also request RSC payloads,
so we inspect in DevTools what the worker sees for a client navigation versus a reload.

**Done when:** `pnpm build && pnpm start`, DevTools, Application, Service Workers shows it
activated; Cache Storage has the precache; with **Offline** ticked the app shell loads.

**As built (done 2026-12-10)**

- **D2 decided: configurator mode** (`@serwist/next` + `@serwist/cli` + `serwist` + `esbuild`, all
  dev dependencies). `@serwist/turbopack` was rejected: its route handler exports `dynamic`,
  `dynamicParams` and `revalidate`, which Next 16 removed when `cacheComponents` is on. Webpack was
  rejected: it would drop Turbopack for production.
- `serwist.config.mjs` (`.mjs`, because `package.json` has no `"type": "module"`): build step input.
  `precachePrerendered: false` and explicit `globPatterns` (the defaults precache every prerendered
  page, including signed-in ones, and all of `public/`, which would add the 946 KB QR decoder for
  every visitor; they also miss `woff2` fonts). Adds `/offline` with the Next build id as revision.
- `app/sw.ts`: `skipWaiting: false` (a new version waits; Serwist already listens for a
  `SKIP_WAITING` message, which is what the Phase 7 "Refresh" button will send), `clientsClaim: true`,
  `navigationPreload: true`, ONE runtime rule (navigations use `NetworkOnly`) and the `/offline`
  fallback. The rule is required: `fallbacks` only fires when a runtime rule fails, so with an empty
  rule list an offline navigation would show the browser's error page.
- `tsconfig.sw.json` type-checks the worker with `webworker` types, apart from the app's `dom`
  types; `pnpm typecheck` runs both. `app/sw.ts` is excluded from `tsconfig.json`.
- `package.json`: `build` is now `next build && serwist build serwist.config.mjs`.
  `public/sw.js(.map)` is gitignored and ignored by ESLint (generated, minified).
- `src/core/pwa/ServiceWorkerProvider.tsx` wraps Serwist's `SerwistProvider` instead of the planned
  `register-sw.tsx`, because the provider also gives `useSerwist()` for Phase 7. Three non-default
  settings, each covered by a test: `disable` outside production; `reloadOnOnline: false` (the
  default calls `location.reload()`, against the no-full-page-reload rule); `cacheOnNavigation:
false` (the default makes the worker cache every page visited, signed-in ones too).
- `next.config.ts`: `/sw.js` is served with `Cache-Control: no-cache`. No CSP change: `worker-src`
  falls back to `script-src`, which already allows `'self'`.
- `app/offline/page.tsx`: static page, outside the `(app)` group (no `/api/auth/me` call).
- **Measured:** the build precaches 73 URLs, 3.32 MB (47 JS/CSS chunks, fonts, the two icons,
  `/offline`). None is an `/api` URL, a signed-in page or the WASM decoder. The size includes the
  admin and organizer chunks, because every route's chunks are in `.next/static`. Revisit in Phase 4
  if 3.3 MB on first visit is too much (option: precache only what `/offline` needs and cache the
  rest on demand).
- **Verified in a real Chrome against `next start`** (script kept out of the repo; the Playwright
  version is Phase 8): the worker registers at `/sw.js` with scope `/` and controls the page without
  a reload; 73 entries are cached; with the server stopped, both a visited page (`/events`) and a
  never-visited page (`/speakers`) show the styled `/offline` page with no failed static request; on
  `next dev` there is no registration and no cache.
- **Until Phase 4, every page shows `/offline` when offline, including pages already visited.**
  Showing visited pages from cache is Phase 4 (PWA-5).
- **Still open:**
  1. On Vercel, check that `public/sw.js`, written after `next build`, is deployed and served
     (deploy checklist). Not testable locally.
  2. Run `pnpm build` once on CI: the build now has two steps.
  3. After a RSC client navigation (a `<Link>` click, no document request) the worker does not see a
     `navigate` request; how that behaves offline is for Phase 4 to observe and decide.

---

### Phase 4: Runtime caching rules (PWA-3, PWA-4, PWA-5)

**Goal:** previously viewed public data keeps working offline, and sensitive data is never cached.

**Concepts:** CacheFirst, NetworkFirst, StaleWhileRevalidate, NetworkOnly, expiration plugin,
rule **order** (first match wins). Docs: [Workbox strategies](https://developer.chrome.com/docs/workbox/modules/workbox-strategies) ·
learning guide Topic 3.

**Files:** `src/core/pwa/sw-routes.ts` (pure matchers + the strategy for each URL, unit-testable
without a browser) · `app/sw.ts` (uses it) · `src/core/pwa/__tests__/sw-routes.test.ts`.

**The rule table as first planned. SUPERSEDED by "As built" below, which corrects rows 5 to 8:**

| #   | Match                                                                                                     | Strategy                           |
| --- | --------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1   | Any non-GET request                                                                                       | NetworkOnly                        |
| 2   | `/api/auth/*`, `/api/me/*`, `/api/admin/*`, `/api/organizer/*`, `/api/cron/*`, `/api/google/*`            | NetworkOnly                        |
| 3   | `/api/polls/*`, `/api/sessions/*/polls*` (incl. `/stream`), registrations, check-ins, attendees, payments | NetworkOnly                        |
| 4   | `/_next/static/*`, fonts, `/icons/*`, `/vendor/*` (the WASM decoder)                                      | CacheFirst (precache for the wasm) |
| 5   | Event, speaker, venue images (CMS and uploads)                                                            | CacheFirst + expiry (count, age)   |
| 6   | `GET /api/events/[id]/sessions*`                                                                          | NetworkFirst, 3 s timeout          |
| 7   | `GET /api/events`, `/api/events/slug/*`, `/api/speakers*`, `/api/venues*`, `/api/states`                  | StaleWhileRevalidate               |
| 8   | Document navigations to `/events/*`, `/speakers/*`, `/venues/*`, `/privacy`, `/terms`                     | StaleWhileRevalidate               |
| 9   | Any other navigation without a cached copy                                                                | Fallback to `/offline`             |

The `/api/me/*` rule is NetworkOnly **on purpose**: personal data takes the page-level path in
Phase 6 (decision D1).

**Pitfalls:** a catch-all rule above the NetworkOnly ones caches logins and votes; caching a 401
or an error response (only cache `status 200`); an opaque cross-origin image (CMS host) eating
the quota; no expiry, so the cache grows forever.

**Done when:** visit an event, its schedule, a speaker; go **Offline**; they all reopen. Login and
a vote attempt fail normally. Cache Storage never contains `/api/auth`, `/api/me` or `/api/polls`.

**As built (cache layer done 2026-12-10; the visible offline result is OPEN, see the last list)**

The rules live in `src/core/pwa/sw-routes.ts` (`getCachePolicy`, plain code, one tested row per
URL) and `app/sw.ts` turns each policy into a Serwist strategy. **Deny by default**: a request is
saved only if it is on an allow-list; a request that matches no rule is not touched by the worker.

| Policy          | What                                                                                                                                                                                                                   | Strategy                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `network-only`  | Any non-GET; any other site; every `/api/*` not listed below; page-data requests (`RSC` header or `_rsc=`); every page not listed below (dashboard, my-tickets, payment history, organizer, admin, checkout, login...) | no rule (browser default), navigations use NetworkOnly so `/offline` shows |
| `static-assets` | `/_next/static/*` (hash in the name; the precache already holds most)                                                                                                                                                  | CacheFirst, 100 entries, 30 days                                           |
| `images`        | Images from our own origin                                                                                                                                                                                             | CacheFirst, 60 entries, 30 days                                            |
| `public-data`   | `GET /api/events`, `/api/events/slug/[slug]` (includes the schedule), `/api/events/slug/[slug]/sessions/[id]`, `/api/states`                                                                                           | NetworkFirst, 3 s timeout, 60 entries, 7 days                              |
| `public-pages`  | `/events`, `/events/[slug]`, `/events/[slug]/sessions/[id]`, `/privacy`, `/terms`                                                                                                                                      | NetworkFirst, 3 s timeout, 30 entries, 7 days                              |

All strategies save only status 200. Cache names carry a version (`public-data-v1`...): bump it when
a saved shape changes, so old copies are not read by new code.

**Corrections to the first plan (found by reading the real routes):**

1. The schedule is not at `GET /api/events/[id]/sessions`: that needs `SESSION_MANAGE` (organizer).
   The public schedule is the `sessions` array inside `GET /api/events/slug/[slug]`. The organizer
   endpoint stays network-only.
2. Speakers and venues are not saved: same URL, more rows for an admin (`canManage`).
3. Pages use NetworkFirst, not StaleWhileRevalidate: after a deploy a saved page would point at old
   build files and break once.
4. CMS images are not saved (different origin: hidden status, quota). See section 2.3.

**New piece, not in the first plan:** `OfflinePageSaver` (mounted in the root layout, inside
`Suspense`) calls `savePageForOffline`, which asks the worker to save the current page, **only** if
`isOfflinePagePath` says it is a public page. Needed because most visits here are in-app link
clicks, which load only page data, never the page as a document; without it those pages would never
be saved. It replaces Serwist's `cacheOnNavigation`, which saves every page (see Phase 3).

**Terms and Privacy are precached (added 2026-12-10, on request).** `serwist.config.mjs` lists
`/terms` and `/privacy` next to `/offline` (same build revision), so the worker holds 75 URLs now (73
before). They are static, small and outside the signed-in shell (no `/api/auth/me` request), so they
open offline even if never visited. Verified in a fresh Chrome profile: only `/events` was opened, the
server was stopped, and both pages opened with their real content; a never-opened event still showed
`/offline`. Trade-off: served from the precache they are not "ask the server first" like other public
pages; a new text arrives when the next worker version is installed (Phase 7 adds the refresh
prompt). If one precache entry fails to download, the whole worker install fails and is retried.

**Verified in a real Chrome against `next start`** (scratch scripts, not in the repo; Playwright
versions are Phase 8; the server is stopped with SIGKILL, because SIGTERM leaves open keep-alive
connections answering):

- A page reached by an in-app click (no reload) and a page loaded as a document are both saved,
  together with their data; the events list and its data too.
- Nothing forbidden is saved: no `/api/auth`, `/api/me`, `/api/speakers`, `/api/venues`,
  `/api/admin`, `/api/organizer`, `/api/polls`, no `_rsc` URL, no signed-in page.
- Server down: saved event data is answered by the worker (200, real title); never-seen data, login
  state, speakers, venues, personal data and a POST all fail. A never-opened event, `/dashboard` and
  `/my-tickets` show the `/offline` page. A saved page is answered by the worker.
- Tests: 56 rows for the rule list, plus the page-saving piece; 570 suites, 8,621 tests pass.

**RESOLVED 2026-12-10 by the offline shell fix (see Phase 5 "As built so far"; the Phase 4 status
is `Done`). What was open:** a saved page opened offline does not show its
content. The signed-in shell (`DashboardSession`) asks `/api/auth/me`, which is never saved, and a
network failure there replaces the whole page with "We couldn't load your account" (a deliberate,
tested rule, `DashboardSession.test.tsx`). With a real offline connection React Query would also
pause that query and the shell would stay on its loading skeleton. So "they all reopen" is not met
from the user's point of view, although the saved copies and the worker are correct. Needs a
decision (proposed for the start of Phase 5, together with the offline banner): when `/me` fails
because there is no network, show the page as if the user were unknown, with an offline notice, and
make `/me` fail fast instead of pausing. Also still untested for that reason: an in-app link click
while offline (Next should retry as a full page load, which the worker answers).
Also noticed, not caused by this phase: `pnpm build` prints `cookies()` prerender errors for
existing API routes (`/api/google/status`, `/api/me/*`, `/api/health`...); the build still exits 0.

---

### Phase 5: Offline experience (PWA-2, ERR-3)

**Goal:** the UI tells the truth when offline, and nothing fails silently.

**Concepts:** `navigator.onLine` (only "maybe"), `online`/`offline` events, React Query
`networkMode`, `onlineManager`, `refetchOnReconnect`. Docs: MDN
[Navigator.onLine](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) ·
[React Query network mode](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode).
The Next.js `useOffline` hook is **experimental**; we read its guide first and decide if it adds
anything over React Query.

**Files**

| File                                       | Purpose                                                                |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| `src/core/network/use-online-status.ts`    | Hook returning `online` / `offline`                                    |
| `src/core/ui/OfflineBanner.tsx`            | Banner "You're offline: showing saved data", mounted in the layouts    |
| `app/offline/page.tsx` (full version)      | Explains the state and lists **recently viewed events**                |
| `src/core/pwa/recently-viewed.ts`          | Small list kept in `localStorage`, written when an event page opens    |
| Event, session, checkout components (edit) | Disable register, book, vote, pay with the reason "Needs a connection" |
| `QueryProvider.tsx` (edit)                 | `networkMode`, `refetchOnReconnect` defaults, tuned per query          |
| Tests                                      | Hook and banner (RTL, dispatch `offline` event); disabled buttons      |

**Pitfalls:** trusting `onLine === true`; hiding buttons instead of disabling with a reason;
showing cached data with no "last updated" hint; treating "no network" the same as "server error".

**Done when:** offline shows the banner, viewed events open, writes are disabled with a reason, an
unseen page shows `/offline` with the recently viewed list, and going back online refetches.

**As built so far (2026-12-10): the offline shell fix.** Done first because without it Phase 4's
saved pages could not be seen. Done since: `useOnlineStatus`, the in-place offline state, and the
disabled write buttons, the offline banner and the recently viewed list (see the sections below).
**Phase 5 closed 2026-12-10 by the user's decision.** Two items of the original list were
deliberately NOT built: the "last updated" hint on saved data, and a dedicated check that going back
online refetches the data on screen (the guard already retries by itself every 5 s, and the
`/me` probe recovers the shell). Revisit them in Phase 8 if the audit asks for them.

- **The problem:** the signed-in shell (`DashboardSession`) asks `/api/auth/me` before it shows any
  page. That answer is never saved (personal), so offline the request fails, and the shell replaced
  the whole page with "We couldn't load your account" (an old tested rule). Offline with
  `navigator.onLine` false, React Query would also have paused the request, leaving the skeleton for
  ever. The same flaw hit a signed-in user whose connection dropped while the page was open.
- `src/core/api-client/network-error.ts`: `isNetworkError` (no answer at all, `code` NETWORK_ERROR)
  and `isOfflineFailure` (a network error while the browser says it is offline).
- `src/core/api-client/retry-policy.ts`: the default retry rule, moved out of `QueryProvider` and
  extended: a network failure is not retried while offline (it cannot pass), still retried when the
  browser thinks it is online (a server that is down may come back).
- `useMe`: `networkMode: "always"`, so `/me` is sent even when offline and fails at once (measured:
  the offline notice appears about 300 ms after the drop) instead of being paused.
- Public data hooks (`useGetPublicEvent`, `useGetPublicEventList`, `useGetPublicSession`,
  `useGetStateList`): `networkMode: "offlineFirst"`, so the request is sent once and the worker's
  saved copy can answer; with no answer an error shows at once.
- `PermissionProvider`: new `isSessionUnknown` (`/me` failed without a 401 and no user is cached).
  Distinct from `isGuest`, which only a 401 means. No permissions, not shown as signed in.
- `SidebarNav`: the one "signed-in" link (Dashboard) is hidden when the user is unknown.
- `DashboardSession`: a network failure no longer blocks the page. With no cached user the shell
  shows the page as an unknown user; with a cached user (a refetch failed) it keeps that user. Any
  other failure (a 500) keeps the retryable error screen.
- `DashboardShell`: new `isOffline` prop: an "You're offline" notice in the main area, and no Log in
  / Sign up in the top bar or side menu (they would only fail). The notice is temporary, to be
  replaced by the app-wide banner.
- Tests: `DashboardSession.test.tsx` rewritten for the new rule (offline page shown, nobody shown as
  signed in, no permissions, `/me` asked while offline, cached user kept on a failed refetch, notice
  cleared when the connection returns, a 500 still blocks); unit tests for the two helpers and the
  retry rule; one test per public-data hook that the request is sent when the browser says offline.
  The `/me` test was checked to FAIL when `networkMode` is removed. 575 suites, 8,651 tests pass.
- **Verified in a real Chrome against `next start`** (server killed with SIGKILL):
  saved event pages show their content offline with the notice, no account error, no Log in, no
  Dashboard or signed-in-only links; the never-opened event, `/dashboard`, `/my-tickets` and
  `/payment-history` show `/offline`; an in-app link click while offline works (Next retries it as a
  full page load and the worker answers it); a connection drop while a page is open keeps the page
  and shows the notice in about 300 ms; on a refocus after the server returns, `/me` answers 401, the
  notice disappears and Log in returns.
- **First-visit fix (found by the user, reproduced 2026-12-10):** after a build, opening an event
  as the FIRST page and then going offline showed `/offline`, and Cache Storage had no
  `public-pages-v1`. Cause: the worker is installed while the page loads and only takes control
  about 2 seconds later. During that window the page's "save me" message (sent once, at mount) had
  no one to hear it, and its data requests did not pass through the worker; nothing asked again.
  My earlier tests always reloaded once before going offline, which hid it. Fix: `OfflinePageSaver`
  now also listens for the browser's `controllerchange` event; when control arrives it sends
  "save me" again and runs `queryClient.refetchQueries({ type: "active" })`, so the on-screen data
  requests pass through the worker and are saved too. For that it moved INSIDE `QueryProvider` in
  `app/layout.tsx`. Verified in a fresh Chrome profile: `public-pages-v1` holds the event about 2.6
  s after the first load, and with the server stopped the event opens with its content. Caveat: the
  page requests its data only after the `/api/auth/me` answer, so going offline before that arrives
  (about 10 s against a cold Neon database here, about 1 s warm) leaves the page saved without its data.
- **`/offline` keeps ONE link, "Browse events", as a plain `<a>` (user decision, final).** It was
  briefly removed and then restored at the user's request: without it an offline user cannot reach
  the saved event list. As a `next/link` it first tried an in-app navigation (a page-data request
  that fails offline) and only then loaded the page, because the worker shows this page at the
  address the user asked for, so the app's router cannot "navigate" away from it softly. As a plain
  `<a>` the first request after the click is the page itself (`DOC /events`): one clean page load,
  nothing failing first. A test asserts it is the only link and there is no button. Checked in
  Chrome: the offline page itself does NOT reload (one document request; the second `framenavigated`
  is a same-document URL update).
  Known and inherent: offline, clicking a link between two SAVED pages is also a full page load
  (Next's fallback when the page-data request fails), because saved pages come from the document
  cache, not from the router. Avoiding it would mean saving page-data (RSC) responses, which is
  fragile and was not done.
- **The browser's `online` event is NOT relied on for recovery** (found while testing). In my Chrome
  runs no `/api/auth` request followed a synthetic `online` event, although an isolated React Query
  test shows the event does refetch a failed query (cause never found). So recovery uses polling
  instead (see "Offline state" below), which works whether or not the event arrives. A real phone
  changing network was not tested. Chrome's offline mode DID set `navigator.onLine` to false when
  switched on before the page loaded, and a saved page rendered correctly in that state.

**Offline state (2026-12-10, on the user's request): "a request that cannot be served must show the
offline message, not a skeleton that never ends".** Two causes of the endless skeleton, both seen
in a real Chrome: the browser reports offline, so React Query PAUSES the request for ever; or the
network is weak, so the request hangs (15 s timeout, two retries: 45 to 50 s of skeleton).

- `src/core/network/use-online-status.ts`: `useOnlineStatus()` (the browser's flag and events).
- `src/core/network/query-blockage-store.ts` + `use-query-blockage.ts`: watches React Query's cache.
  A query counts only if it is on screen, has NO data, and is not marked `meta: { offlineOk: true }`.
  "Offline" = paused, or failed with a network error. It also records how long a query has waited.
- `src/core/network/OfflineState.tsx`: THE offline message, shared. The `/offline` page and the
  in-place state render this same component (a test asserts the texts are identical); only the action
  differs (the "Browse events" link, or "Try again").
- `src/core/network/OfflineGuard.tsx`: wraps the page inside the shell. Offline or a network error:
  shows the message at once. No answer after `SLOW_AFTER_MS` (10 s): "This is taking too long". The
  page is HIDDEN, not unmounted, so it returns by itself. A page that ALREADY has its data is never
  replaced (the banner tells the user). While the offline message shows, it asks again every
  `AUTO_RETRY_MS` (5 s), after copying the browser's `navigator.onLine` into React Query (which only
  learns it from events, and a missed event would keep every request paused for ever). No reload, no link.
- `useMe`: `meta: { offlineOk: true }` (never saved on purpose, so EXPECTED to fail offline; without
  this a saved page would be hidden). The "is the server back?" polling is NOT in `useMe` (see the
  flicker fix below): it is `useRetryMeWhileUnreachable`, used once in `DashboardSession`.
- `DashboardSession`: the banner shows when the browser says offline too, not only after `/me` fails.
- Decision taken for the user (they did not choose): a page that already loaded STAYS on screen with
  the banner; the message replaces only a page that cannot load. Known limit: the guard works at page
  level, so if a filter change on a loaded page makes a NEW query that cannot load, the whole page
  area (filters included) is replaced until it can load; the side menu stays usable.
- Verified in a real Chrome (fresh profile, `next start`): WEAK connection (server frozen so it accepts
  and never answers): normal loading for the first seconds, "taking too long" at about 10 s, and the
  page appears by itself when the server answers. DEAD connection: a never-loaded page shows the
  offline message in about 0.4 s; a loaded page stays with the banner. Recovery with no click and no
  event: page and banner both return (17 s including a slow server restart). No page reloaded. The
  saved pages, the first-visit flow, and the never-saved pages (`/offline`) still behave as before.
- Tests: store (each rule), guard (offline, network error, 500, data already loaded, opt-out, slow,
  auto retry, missed online event), shared message, hooks, shell integration; two of them were checked
  to FAIL when the behavior they guard is removed. 580 suites, 8,697 tests pass.

**Flicker fix (2026-12-10, found while checking the disabled buttons in Chrome).** With a dead server
and a browser that still says "online", the screen blanked every 8 seconds. Cause: React Query puts a
query that NEVER had data back to `pending` each time it is fetched again. Two things fetched again
every 5 s: the `/api/auth/me` polling (the whole shell shows its loading skeleton while that query is
pending; seen in Chrome as a blank page; by the code, the cards under it would also fall back to
"Checking your registration…"), and the guard's own retry (the
offline message vanished while the page's query was pending, then came back). Unit tests could not see
it at first, because React Query tells React with a `setTimeout`, one hop per layer.

- `useRetryMeWhileUnreachable` (auth feature): checks with a plain `getMe()` call and does NOT touch
  the query while nothing answers. The user answers: written straight into the cache. Any other
  answer (a 401 for a guest): the query asks again, so its error state is real. One check at a time;
  stops when the server is reachable again or the shell goes away; ignores an answer that arrives
  after it was told to stop. Replaces `useMe`'s `refetchInterval`.
- `OfflineGuard`: keeps the message (`heldReason`) from the moment a retry starts until it ends; the
  "Try again" button shows as working meanwhile; retries never stack.
- Verified in Chrome: sampling every 2 s for 24 s, the message stays steady after the first 8 s (before,
  it alternated with a blank page every 4 s). Weak, dead and recovery scenarios re-run: same results as
  before, recovery with no click (11.7 s), no page reload.
- Known and left alone: with the browser "online" but the server dead, a saved page needs about 3 s to
  show (the retry of `/me`: 1 s + 2 s). A page saved WITHOUT its data (the first visit hit a cold
  database before the data was saved) shows the offline message after about 7 s, then stays steady.

**Disabled write buttons (2026-12-10, on the user's request: "disabled buttons with a reason").**
The rule: a button that changes something on the server is disabled while offline, with the reason
written under it. Not hidden.

- `src/core/network/use-is-offline.tsx`: `useIsOffline()` = the browser says offline OR the shell found
  the server unreachable (`ServerUnreachableProvider`, set by `DashboardSession` from the same fact as
  the "You're offline" notice, so a button is never enabled under that notice).
- `src/core/network/NeedsConnectionNote.tsx`: the reason text, "You're offline. Reconnect to {action}.";
  renders nothing while online, so a caller always renders it. `Button` itself was NOT changed (it also
  renders in server components, and a hook there would break).
- Applied to: Register (event card), Cancel registration, Book session, Cancel seat (session card),
  Submit vote, Remove my vote, Pay (checkout). Other writes (organizer and admin forms) are not
  disabled one by one: they fail at once with the normal error (next point).
- `QueryProvider`: mutations use `networkMode: "always"`. Before, a mutation clicked offline was PAUSED
  by React Query and sent when the connection returned: a seat booked or a ticket cancelled minutes
  later, with nobody watching. That is a queued write, which section 2.2 says we do not do. Now it is
  sent at once and fails at once with a network error the page already knows how to show.
- Cards offline: when the account or the registration could not be loaded for lack of a connection,
  the card says "Registration needs a connection" / "Booking needs a connection" with the button off,
  not the red "We couldn't check your account" (kept for real server errors). A user already loaded
  stays known (`useRegistrationViewer`) and a registration already loaded stays shown when a refresh
  fails for lack of a connection (only a network failure; a 500 still shows the error).
- An ended event (and a started session) is reported as such even when the account is unknown, as it
  already was for guests and staff.
- Tests: hook and note, the mutation default, both cards (disabled with reason, no request sent, no
  account error, known user kept, saved registration kept, a 500 still an error), checkout, vote form,
  shell sharing the fact, the two state functions. The guards were checked to FAIL when removed
  (mutation default, shell sharing, known user kept, saved registration kept, register disabled, the
  guard's held message, the polling). 587 suites, 8,789 tests pass.
- Verified in Chrome (`next start`, server killed, page opened from the saved copy): the event card shows
  no account error; for an event that has ended it says "This event has ended". Not verified in a real
  browser: a signed-in attendee with an open registration (needs a login), so the disabled Register /
  Book buttons are covered by unit tests only.

**Offline banner and recently viewed list (2026-12-10).**

- `src/core/network/OfflineBanner.tsx` (the plan said `core/ui`; it sits next to the hook it reads):
  THE one "You're offline" notice (an info `Alert`, role status). It reads `useIsOffline()`, so it says
  the same as the disabled buttons. It never replaces a page (that is `OfflineGuard`, only for a page
  with no data). Mounted once per layout: `DashboardShell` (replaces the old one-off notice; it shows
  for a known user too) and `AuthShell` (login, sign up, reset: "Logging in, signing up and resetting a
  password all need a connection." Without it a failed log in looks like a wrong password).
- `DashboardSession` now wraps the WHOLE shell in `ServerUnreachableProvider` (before, only the page
  was inside it), because the banner is in the shell. Moving it back makes six session tests fail.
- The existing `OfflineBanner` in `features/agenda` is the Phase 6 mock (sample data, "saved at"); it is
  a different thing and is wired in Phase 6.
- `src/core/pwa/recently-viewed.ts`: a list of up to 8 events (`slug`, `title`, `viewedAt`) in
  `localStorage`, newest first, no duplicates, parsed with Zod (a damaged value is an empty list, a
  full or blocked storage never throws). Public facts only, so it is not cleared on logout.
  `onlySavedEvents` keeps only events whose page is really in the service worker's `public-pages`
  copies: a link to a page that was never saved would just show `/offline` again.
- `src/features/events/hooks/useRecordRecentEvent.ts`, called by `PublicEventDetail`: records an event
  only once it has loaded (not while loading, not for a 404 or a network failure).
- `src/core/pwa/RecentlyViewedEvents.tsx`, on `app/offline/page.tsx` under the message: "Recently
  viewed, available offline", plain `<a>` links (same reason as "Browse events"). Renders nothing when
  there is nothing to list, so the page is unchanged for a new visitor. The page stays static; the list
  is read in the browser after the first render.
- Tests: banner (offline, back, server unreachable, own text, status role), auth shell, recently-viewed
  logic, the list component (saved only, order, damaged value), the `/offline` page, the event page
  recording. Each guard was checked to FAIL when removed. 591 suites, 8,827 tests pass.
- Verified in Chrome (`next start`, worker in control, server killed): login shows the banner when the
  browser goes offline and loses it when back, form still there; `/offline` lists the two events opened
  (newest first) and hides one whose page was never saved; clicking a listed event opens it from the
  saved copy. Not verified in a real browser: the banner over a signed-in known user (needs a login;
  unit tested).

**No polling (2026-12-11, user decision; replaces the 5-second retry loops built earlier in this phase).**
Measured in Chrome with the page saved but its data not, and the server dead: 31 API calls in 40 s
(browser says online) and 16 (browser says offline), for as long as the person stayed on the page.
Two loops caused it: `OfflineGuard` re-asked for every data-less query every 5 s (each time with the
1 s + 2 s retries of the usual rule), and `useRetryMeWhileUnreachable` asked `/api/auth/me` every 5 s.
Both are gone. The user's rule: hold the online state in a hook that follows `navigator.onLine` and the
browser's events, ask ONCE when it comes back, and do not poll.

- `src/core/network/use-on-reconnect.ts`: `useOnReconnect(callback)`, built on `useOnlineStatus`
  (state from `navigator.onLine` plus the online and offline events). Calls once on each offline to online
  change; not on first render, not while the browser stays online; a page that loaded offline counts.
- `OfflineGuard` and `useRetryMeWhileUnreachable` use it. No timers: `AUTO_RETRY_MS` and
  `NETWORK_RETRY_MS` are gone. The "Try again" button stays. A server that is dead while the browser still
  says "online" fires no event: there "Try again" (and the window regaining focus) is the way back.
- Clear message for the user's own pages: a query can say `meta: { offlineSubject: "agenda" }` (My
  agenda and My tickets do); the blockage store reports it and `OfflineState` shows "Nothing of your
  agenda is saved on this device yet. Open this page once while you're online and it will be available
  offline." (worded to fit one thing or many). A weak connection never uses it.
- After the change, same measurement: 4 calls (all at page load) and 2 calls, then silence.
- Tests: the hook, both users of it (each checked to fail when the hook is removed; one test uses a query
  that does not refetch by itself, so only the guard can pass it), the store's subject, the message, the two
  hooks' `offlineSubject`. For test authors: dispatch the offline and online events in separate `act`
  calls, never inside one outer `act` (React batches them into "no change").
- Not done on purpose: prefetching the agenda or tickets after sign-in (the user said no). So a page
  opened offline whose data was never opened online shows the message above.

**Speakers and venues lists, saved while the worker installs (2026-12-10, user request).** Only the
TOP-LEVEL pages `/events`, `/venues`, `/speakers` (not one speaker or one venue), with their first
data. No API or schema change (the user ruled that out).

- `src/core/pwa/sw-routes.ts`: `/speakers` and `/venues` added to the public page list;
  `/api/speakers` and `/api/venues` (the lists only) added to the public data list, same rule as
  events: ask the server first (3 s), saved copy as backup. `WARM_UP_PAGES` and `WARM_UP_DATA` hold the
  three pages and the exact first-view address of each list's data.
- `src/core/pwa/warm-up.ts` + `app/sw.ts` (`install` listener with `waitUntil`): fetches those six
  addresses and saves them in the same copies the rules use. `cache: "reload"` so it always asks the
  SERVER, never the browser's HTTP cache (the data saved is the newest at install time). Only a 200
  is saved; one failing address does not stop the others; nothing throws. It runs again for every new
  version of the worker. Time limit 30 s per request: measured 25 s for the first events answer after a
  cold start, and a shorter limit saved nothing. Only the worker's "installed" step waits; the page does not.
- Hooks `useGetVenueList` and `useGetSpeakerList`: `networkMode: "offlineFirst"` (like the event hooks),
  otherwise React Query pauses the request while the browser says offline and the worker is never asked.
- The saved address must equal what the page asks for. `warm-up-urls.test.tsx` renders the real three
  pages and compares, so a changed first request fails there.
- **Known limit (written in `sw-routes.ts`):** the routes answer an admin with more from the same URL
  and the worker cannot see who is signed in. A copy saved from an admin's answer could be shown,
  OFFLINE only, to another person on the same browser. Closed by Phase 6 (clear this copy when the
  session ends) or by a public-only variant of the routes (rejected for now: no API change).
- **Page size 10 (2026-12-11, user decision):** the three pages ask for 10 items (`PAGE_SIZE = 10` in
  `EventBrowse`, `VenueDirectory`, `SpeakerDirectory`) and `WARM_UP_DATA` says `pageSize=10`. Change
  them together: `warm-up-urls.test.tsx` fails when they differ. The pagination bar works with any size
  (`TablePagination` has no size picker; the shared `NumberedPagination` offers 10, 25, 50 with 10 first).
  Server defaults, only used when a client sends no `pageSize` (ours always does): venues 10, speakers 5,
  events 12.
- The runtime rule is NetworkFirst, not cache-first: online you always get the server's newest answer;
  the saved copy is only the backup. Lists not opened for a while keep the install-time copy until the
  next visit or the next worker version (copies expire after 7 days).
- Tests: rules (sw-routes), warm-up (right copies, only 200, failures, time limit, HTTP cache bypass,
  replaces the old copy), the three first-view addresses, the two hooks offline. Each guard was checked to
  FAIL when removed. 595 suites, 8,858 tests pass.
- Verified in Chrome (`next start`, fresh profile, only `/privacy` visited, server killed): the three
  pages and three data addresses are saved; saved venues data equals the live answer; `/venues`,
  `/speakers` and `/events` open offline with their lists; a single speaker page shows the offline page.

---

### Phase 6: Personal offline data and logout safety (PWA-4, PWA-2)

**Goal:** the user's own **agenda and tickets (with QR)** open offline, and never leak to the next
person on the same device.

**Concepts:** React Query persistence (`@tanstack/react-query-persist-client` with an IndexedDB
persister), `buster` (cache version), `dehydrateOptions` (persist only chosen queries), clearing
on logout. Docs:
[TanStack persistQueryClient](https://tanstack.com/query/latest/docs/framework/react/plugins/persistQueryClient).
Learning guide Topic 6.

**Files:** `src/core/pwa/query-persistence.ts` (persister, which query keys are allowed:
agenda and tickets **only**) · `QueryProvider.tsx` (edit) · the logout hook in the auth feature
(edit: clear the persisted store, and the public service worker caches are left alone) · tests.

**Rules:** persist only an allow-list of query keys; key the store by user id; a different user
logging in finds nothing; **no `window.location`** on logout (project rule), we reset in place.

**Pitfalls:** persisting everything by accident (payments, profile); a persisted shape that no
longer matches the Zod schema after a deploy (the `buster` and the Zod parse protect us);
leaving the store after logout.

**Done when:** user A views agenda and a ticket, goes offline, sees both (QR included). Logout,
then user B logs in offline or online: B sees none of A's data. Passing as a Playwright test.

**As built (2026-12-11, status `In progress`: code and tests done, two real-browser checks open)**

Decisions taken (the recommendations of the explanation): **D6** the stored record also holds `me`
(who is signed in), so the app can open offline AS that person; **D7** only `me`, the agenda list and
the pages of "My tickets" the user opened; **D8** Log out is disabled offline with the reason
"Logging out needs a connection" (the request would fail and leave the session open); **D9** not
encrypted (a ticket code is readable by whoever can use the unlocked, signed-in browser).

- Packages: `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`,
  `idb-keyval`. The persist client needs `@tanstack/react-query` 5.108.7 or newer, so that was bumped
  from 5.104.x (a minor update inside v5; the whole suite passes).
- `src/core/pwa/query-persistence.ts`: the **allow-list** as rules (`PersistRule`: name, key matcher,
  Zod schema, `isIdentity`), `PERSIST_MAX_AGE_MS` (7 days, below the ~24 day timer limit),
  `PERSIST_BUSTER` (`personal-v1`: bump when a stored shape changes), `shouldPersistQuery` (a query
  with DATA, not only status success: while offline a refresh fails and the query becomes `error`
  with its old data, and saving only successes would erase the stored copy exactly then) and
  `keepValidStoredQueries` (what comes back from the device is UNTRUSTED: React Query parses only
  what it fetches, so a stored shape that no longer fits its schema is dropped; a copy saved after a
  failed refresh comes back as a plain finished query with its real `dataUpdatedAt`).
- `src/core/pwa/personal-store.ts`: IndexedDB through `idb-keyval` (`eventsphere-personal`), one
  record `cache:<userId>` per user plus a `current-user` pointer. A save is written only while the
  pointer still names that user (checked at write time, inside the persister's throttle), so a save
  that was waiting during a logout, or one from a second tab after another person signed in, is
  dropped. `wipePersonalStore` deletes the pointer first.
- `src/core/pwa/personal-persistence.ts`: `startPersonalPersistence` (restore, then subscribe, then
  one first save: the subscription only sees CHANGES, and `me` had finished loading before anyone
  knew whose data to keep), `restoreForOfflineStart`, `wipePersonalData`. One user at a time: if the
  record belongs to someone else it is deleted first and that person's personal queries leave memory.
  Calls run one after another. Every storage failure is swallowed (private mode, no IndexedDB):
  nothing is kept and the app works as before; a logout never fails because of it. Restored queries
  get `gcTime` = the max age, or they leave memory after 5 minutes and the next save drops them.
- `src/core/pwa/usePersistPersonalData.ts`, called once in `DashboardSession` before its early
  returns. Signed in: start. 401: wipe the store, memory untouched. Opened with no answer and nobody
  known: restore the remembered person, then `askMeOnceWithoutRetry` (auth feature: one `/me` check
  with no retries, so the notice and the disabled buttons do not wait for the usual 1 s + 2 s retries).
- Rules per feature, exported from their `index.ts`: `mePersistRule` (auth), `agendaPersistRule`
  (only `mine`, not `plannable`), `ticketsPersistRule` (every page of My tickets, the QR is drawn
  from the stored ticket code). `useMe`, `useGetMyAgenda` and `useGetMyTickets` have `gcTime` = max age.
- `useLogout`: waits for the wipe (store, memory) before the logout counts as done. `useLogin`: wipes
  whatever was kept for the previous person. `Log out` is disabled offline.
- **The pages had to be saved too.** Data on the device is useless if `/my-agenda` and `/my-tickets`
  cannot open offline, and the worker never saved signed-in pages. Both pages read no cookie (the HTML
  is an empty shell for everyone; checked: the HTML fetched as a guest and as the signed-in admin is
  byte-identical), so they were added to the worker's page list (top-level only; not
  `/my-agenda/build`).
- **Closes the Phase 4 known limit** (an admin's richer speaker and venue lists saved by the worker):
  `saved-public-lists.ts` deletes every saved speaker and venue list when a session ends and asks for the
  first page of each again, so the worker saves the guest's answer. Verified in Chrome: after logging out
  both lists were saved again.
- Agenda: the offline banner and the sidebar now say WHEN the copy was fetched (`dataUpdatedAt`, with
  the day spelled out when it is not today) instead of the current time; the agenda's own duplicate
  `useIsOnline` hook is gone, the page uses the shared `useIsOffline`.
- Tests: rules and validation, store (pointer, write guard, wipe), runtime (save, restore, user switch,
  wipe, late save, storage failure, buster and age), hook, public-list reset, the three feature rules,
  login and logout, the shell with the real keeping and wiping (offline open, logout, expired session,
  a different person), agenda time. Each guard was checked to FAIL when removed. 606 suites, 8,951 tests.
- Verified in Chrome (`next start`, the local admin signed in): the stored record holds `auth/me` with
  the current buster; the two page shells are identical for a guest and a signed-in user and are saved;
  with the server killed `/my-agenda` opens from the saved copy as the remembered person (Log out
  present, no Log in); logging out through the UI wipes IndexedDB, leaves the page without a reload, and
  the public lists are saved again.
- **Skeleton after a reload with no connection (2026-12-11, measured in Chrome with the server
  killed).** Browser says offline (`navigator.onLine` false): content after 0.16 s, already fast.
  Browser says ONLINE with a dead server: 3.2 s of skeleton, from `/api/auth/me` being retried after
  1 s and then 2 s. `useMe` now has `retry: retryMe`: a network failure is not retried (a 5xx and every
  other error keep the usual rule); the shell recovers by polling every 5 s and by restoring the
  remembered person from the device. After the change: content after 0.15 s on reload and 0.21 s after
  a link click. A link click offline is still a full page load (Next falls back to a browser
  navigation when the page-data request fails; `sw-routes.ts` rule 6 keeps those requests network-only
  on purpose), but it now takes about 0.2 s.
- **Stored copy after a reload offline (2026-12-11).** Two causes, two fixes. (1) React Query starts as
  "online" and learns otherwise only from a browser `online`/`offline` event, so a page opened offline
  sent requests that failed, and the later `online` event (online to online) refetched nothing.
  `QueryProvider` now starts `onlineManager` from `navigator.onLine` when the client is made: offline,
  queries pause; on reconnect every stale active query refetches by itself. (2) My agenda and My
  tickets showed their error whenever `isError`, although a failed refresh keeps the stored data. They
  now keep the data only for a NETWORK error (`showsStoredCopy` in `network-error.ts`); a 500 or 403
  while online still shows the error. Tests: provider start state and reconnect, helper, both pages.
- **Open (not verified in a real browser):** (1) after the last fix (`askMeOnceWithoutRetry`) the offline
  notice and the disabled Log out in real Chrome: before the fix they appeared too late (about 6 s);
  unit and shell tests pass. (2) An attendee's agenda and tickets and the A then B switch: the only
  account available to the script is the admin, who has neither permission. Covered by the shell
  tests with real keeping and wiping only. Playwright (Phase 8) is the place for both.

---

### Phase 7: Updates (proposed PWA-7)

**Goal:** after a deploy, users get the new version without being stuck on an old one.

**Concepts:** the "waiting" worker, `skipWaiting` on user confirmation, `controllerchange`.
Learning guide Topic 10.

**Files:** `src/core/pwa/UpdatePrompt.tsx` (toast "New version available: Refresh") · small
change in `app/sw.ts` (wait for a message before taking over; do **not** surprise-reload a user in
the middle of a form) · tests.

**Done when:** deploy a change, the open tab shows the prompt, Refresh loads the new build.

**As built (2026-12-11, status `Done`)**

Decisions: **D10** one reload, only after the user clicks Refresh (a deliberate exception to "never
reload the page": new script files cannot be loaded any other way); **D11** changed from the
explanation: saved pages are **fetched again** when a new version activates instead of deleted
(deleting would leave the user with nothing offline, and would race with the install-time warm-up);
**D12** a small bar at the bottom, not a modal.

- `src/core/pwa/useUpdateAvailable.ts`: reads `useSerwist()`. `waiting` (a new version installed and
  waiting) makes `updateReady` true; a page opened after the browser installed it is covered by a
  `getRegistration()` check (the event may have fired before the page listened), only when something
  already controls the page, so a first install never shows it. `applyUpdate` sends SKIP_WAITING
  (`messageSkipWaiting`) and reloads ONCE, only when the new version reports `controlling`
  (`isUpdate` true). If another tab applied it, this tab (old files under the new version) is offered
  Refresh too, and Refresh then just reloads. "Later" hides it until the next new version. It asks
  `serwist.update()` every hour and when the tab becomes visible (a tab left open for days never
  navigates, and a browser looks for a new `sw.js` only when it navigates or about once a day), not
  while offline. If the version never takes over, the button works again after 8 s. Without a worker
  (`pnpm dev`) `serwist` is null and nothing happens.
- `src/core/pwa/UpdatePrompt.tsx`, mounted in `app/layout.tsx` inside the worker provider: an info
  `Alert` (role status, polite, takes no focus) with Refresh and Later. Never reloads by itself.
- `src/core/pwa/refresh-saved-pages.ts` + an `activate` listener in `app/sw.ts`: every saved page is
  fetched again from the server (`cache: "reload"`); only a 200 replaces a copy, a failure keeps the old
  one; only pages the worker may save. Why: a saved page names the OLD build's script files, which are
  removed with the old precache, so offline it would break until revisited online.
- Tests: hook (fake Serwist: first install, waiting, already waiting, apply, reload once, takeover
  timeout, other tab, Later, hourly and on-focus checks, offline, cleanup), prompt, refresh. Each guard was
  checked to FAIL when removed. 610 suites, 8,988 tests pass.
- Verified in Chrome (`next start`; "a deploy" = one comment line added to the generated, git-ignored
  `public/sw.js`): no prompt on a first install; after the new version installs the prompt shows and the
  page does NOT reload by itself (checked 3 s later); Later hides it and a re-check of the same version
  keeps it hidden; a page opened while a version waits shows it; Refresh causes exactly one real reload,
  no prompt afterwards, the new worker is active; a second tab says "updated in another tab"; a saved
  page that was never visited again (`/venues`) was refetched at activation (its `Date` moved forward).
- **Bug found by the user and fixed (2026-12-11): Refresh did not reload.** Serwist's `isUpdate` means "a
  worker CONTROLLED the tab when it loaded", so a tab opened before the first install (or after a hard
  reload, which bypasses the worker) gets `isUpdate: false` on every later takeover, and the hook ignored
  it. Fix: when THIS tab asked for the update, reload on the takeover whatever `isUpdate` says; and "first
  install or update?" now uses whether a worker existed when the tab loaded (`hadWorkerRef`). The Chrome
  check I first ran reloaded the tab after the first install, so it hid the bug: always test the
  never-reloaded first tab too (`update-first-tab.mjs`) and the hard-reload tab (`update-uncontrolled.mjs`).
  Before the fix a hard-reloaded tab got the new worker silently, with no prompt at all.
- **Also fixed (2026-12-11): endless `/api/google/status` requests on My agenda.** The Google Calendar
  card's status query has no data offline, and `OfflineGuard` counts every on-screen query without data
  as "this page cannot load": it hid the whole agenda (which is available from the device) and asked for
  the status again every 5 s. `useGetCalendarStatus` now has `meta: { offlineOk: true }` (the rule for a
  query that is expected to fail offline) and `networkMode: "always"` (it fails at once instead of
  waiting paused behind "Checking Google Calendar…"); the card says "You're offline. Google Calendar
  needs a connection." instead of a red error. Rule for any new side card or widget: if it is not the
  page's main data and is never saved offline, give its query `offlineOk`.
- **Not verified:** a real deploy. On Vercel, `public/sw.js` is written AFTER `next build`: check that it
  is served (and not cached) there. That is the Phase 3 open item, and it matters most here: if the new
  `sw.js` is not served, updates never reach anyone.

---

### Phase 8: Test, audit, document (all PWA IDs)

**Goal:** prove it works and be able to defend it.

- **Playwright:** visit an event, `context.setOffline(true)`, reload, assert content and banner;
  unseen page shows `/offline`; login is not served from cache; the user A to user B test.
- **Unit:** `sw-routes` (every row of the rule table), hook, banner, install prompt, persistence
  allow-list.
- **Lighthouse (PWA + Performance):** installable, offline start, themed. Record the scores.
- **Manual matrix:** Chrome desktop, Chrome Android, iOS Safari (installed), Firefox (no install).
- **Docs:** add the "PWA and offline" section to the technical documentation (what is cached,
  what is not, why, iOS limits), update `docs/remaining-work.md`, set `PWA-1` to `PWA-5`, `ERR-3`
  statuses in the catalog, and add `PWA-6` and `PWA-7`.

**Done when:** all tests green, Lighthouse recorded, catalog and docs updated.

---

## 6. Requirement map

| ID    | Requirement                                    | Phases  | Acceptance (short)                                                       |
| ----- | ---------------------------------------------- | ------- | ------------------------------------------------------------------------ |
| PWA-1 | Installable application                        | 1, 2, 3 | Manifest valid, install works on a production build                      |
| PWA-2 | Offline mode                                   | 3, 5, 6 | Viewed pages open offline, banner shown, `/offline` for unseen pages     |
| PWA-3 | Cached assets                                  | 3, 4    | Static files and images served from cache                                |
| PWA-4 | Cached schedules                               | 4, 6    | Event schedule and my agenda available offline, never across users       |
| PWA-5 | Previously viewed event data available offline | 4, 5    | A viewed event, its sessions and speakers open offline                   |
| ERR-3 | Network interruption handling                  | 5       | Clear offline state, writes disabled with a reason, refetch on reconnect |
| PWA-6 | Custom install prompt (proposed)               | 2       | Install button on Chromium, instructions on iOS                          |
| PWA-7 | Update prompt (proposed)                       | 7       | New version triggers a refresh prompt                                    |

## 7. Pitfalls across all phases

- Testing offline in `next dev` and concluding it does not work: the worker is production only.
- A broad cache rule above the NetworkOnly rules.
- Caching anything personal in the service worker cache (decision D1 keeps it out).
- Caching error responses or a 401.
- Forgetting `event.waitUntil` in worker events.
- A cached `sw.js` that never updates.
- Assuming iOS behaves like Android.
- Starting BONUS work (offline check-in queue, push) before all mandatory requirements pass.

## 8. Start

**Phase 1** is first: it needs no dependencies, no database, and no service worker, and it is the
smallest step that makes the app installable-ready. Before writing `app/manifest.ts` I will explain
each field, and I will repeat that explain-first routine in every phase.
