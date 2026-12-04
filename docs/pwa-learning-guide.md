# EventSphere PWA Learning Guide: Installable, Offline, Push

A step-by-step path to learn Progressive Web Apps in depth and then build one into EventSphere.
Each topic has the same shape: **concept → how it maps to this repo → try it yourself → what I
explain while we build → done when**.

Requirement IDs covered: `PWA-1` to `PWA-5`, `ERR-3`, `NOTIF-5` (from
[requirements-catalog.md](requirements-catalog.md)), plus a proposed **push notification** group
(section 6) that the catalog does not have yet.

---

## 0. How we work with this guide

The loop is the same as in `CLAUDE.md`, applied per **block** of 3 topics:

1. **You read** the 3 topics of a block (30–60 min each, with the MDN/web.dev links).
2. **You try** the "Try it" exercise of each topic in DevTools. Nothing in the repo changes.
3. **You choose a mode** for the block: _Learn_ (you write the code, I give hints and review) or
   _Build_ (I write it). Modes can be split per topic.
4. **While building**, I follow the _teaching protocol_ below, so you learn from the code instead
   of just receiving it.
5. After each block, we **verify** (DevTools + Lighthouse + tests) and update the catalog status.

### Teaching protocol (what I do every time I implement a topic)

- **Before each file:** one short paragraph: what this file is, which browser API it uses, and why
  it lives in that folder.
- **Inside the code:** comments only where the _why_ is not obvious (for example, why a route is
  `NetworkOnly`). No comment noise.
- **After each file:** how to see it work: which DevTools panel, what you should see, what it
  looks like when it breaks.
- **At the end of the block:** a walkthrough: requirement ID → files → key decisions → "if you
  change X, Y breaks" → how to verify.
- If I am unsure about a library API (Serwist, web-push), I say so and read its docs first.
  I will not guess.

### Block plan

| Block             | Topics                                                                                                                | You will be able to…                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **A. Foundation** | 1 Manifest & installability · 2 Service worker lifecycle · 3 Caching strategies                                       | Install EventSphere and explain exactly what a service worker is doing |
| **B. Offline**    | 4 Serwist in Next.js 16 · 5 Offline UX · 6 Auth & cache safety                                                        | Browse viewed events and the schedule with no network, safely          |
| **C. Push**       | 7 Push & Notifications concepts · 8 Server side (VAPID, subscriptions, sending) · 9 Service-worker push handling & UI | Receive a notification when the tab is closed                          |
| **D. Ship it**    | 10 Updates · 11 Testing & Lighthouse · 12 Limits (iOS) & optional Background Sync                                     | Deploy a PWA you can defend in a review                                |

Recommended order: A → B → C → D. Block C depends on the service worker from A and B.

---

## 1. What EventSphere has today (checked 2026-12-03)

| Area             | Current state                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest / icons | **None.** `public/` only has the Next.js starter SVGs; `app/favicon.ico` exists. No `app/manifest.ts`, no `viewport.themeColor`.                                                  |
| Service worker   | **None.** `@serwist/*` and `web-push` are not installed.                                                                                                                          |
| Offline UI       | None: no banner, no offline page, no `loading.tsx` / `error.tsx` (see ERR-3 in [remaining-work.md](remaining-work.md)).                                                           |
| Data fetching    | **React Query + axios** ([base-api.service.ts](../src/core/api-client/base-api.service.ts)), not RTK Query. It refreshes the access token on 401 with a single in-flight refresh. |
| Auth             | Access + refresh tokens in **httpOnly cookies**; refresh tokens rotate.                                                                                                           |
| Notifications    | `/notifications` page and `src/features/notifications` exist but run on **sample data**; there are no notification tables or routes yet (NOTIF-1 to 7 are Todo).                  |
| Background jobs  | `ioredis` + `bullmq` are installed and `pnpm worker:email` exists, which is a ready pattern for a push-sending worker. Cron routes exist under `app/api/cron/payments/*`.         |
| Next config      | `cacheComponents: true`, `partialPrefetching: true`, CSP in **report-only** mode in [next.config.ts](../next.config.ts).                                                          |
| Next docs        | Local guides: `node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md` and `offline-support.md` (experimental `useOffline`).                                        |

Two corrections to the older `pwa-offline` skill (CLAUDE.md says the project wins):

- Routes live in **`app/`** (project root), not `src/app/`.
- Server data is React Query, not RTK Query. Cache keys and offline refetch use React Query
  (`networkMode`, `refetchOnReconnect`).

---

## 2. The big picture (read this first)

```
                         ┌──────────────── Browser ────────────────┐
  Your React page  ───►  │   Service Worker (sw.js)                │  ───►  Network / your API
  (EventSphere UI)       │   - sits between page and network       │
        ▲                │   - has NO DOM access, runs separately  │
        │ postMessage    │   - can wake up with the tab CLOSED     │
        └────────────────│                                         │
                         │   Cache Storage   (Request → Response)  │
                         │   IndexedDB       (your own data)       │
                         └──────────────────▲──────────────────────┘
                                            │ "push" event
                                            │
        Your server  ── web-push (signed with VAPID key) ──►  Browser's push service
        (route / worker)                                       (FCM, Mozilla, Apple)
```

Three independent ideas, often confused:

| Idea            | Question it answers                                     | Needs a service worker?                    |
| --------------- | ------------------------------------------------------- | ------------------------------------------ |
| **Installable** | "Can the user add it to their home screen as an app?"   | Not strictly; needs a manifest + HTTPS     |
| **Offline**     | "What happens with no network?"                         | Yes (it is the caching engine)             |
| **Push**        | "Can the server reach the user when the app is closed?" | Yes (the `push` event fires in the worker) |

**SSE vs Push** (EventSphere uses both, for different jobs):

|                              | SSE (NOTIF-5)                              | Web Push                                 |
| ---------------------------- | ------------------------------------------ | ---------------------------------------- |
| Works when the tab is closed | No                                         | **Yes**                                  |
| Connection                   | Open HTTP stream from your server          | Browser ↔ vendor push service            |
| Best for                     | Live in-app updates while the page is open | Re-engage: "your event starts in 1 hour" |
| Needs user permission        | No                                         | Yes (`Notification.requestPermission`)   |

The target flow for a new notification (Block C):

```
event happens → notifications row (Postgres) ─┬─► SSE stream (tab open)  → bell badge
                                              └─► push job (BullMQ) → web-push → OS notification
```

---

# Block A: Foundation

## Topic 1: Web App Manifest & installability (PWA-1)

**What it is.** A JSON file that tells the browser the app's name, icons, start URL, colors and
display mode. With HTTPS plus a valid manifest, Chrome offers "Install app", and the app opens in
its own window with no browser bar (`display: "standalone"`).

**Key concepts**

- `name`, `short_name`, `start_url`, `scope`, `display`, `theme_color`, `background_color`.
- Icons: 192×192 and 512×512 PNG, plus a **maskable** icon (safe zone, so Android can crop it).
- Installability criteria differ by browser; a service worker with a fetch handler used to be
  required in Chrome, so check the current rules rather than trusting old tutorials.
- `beforeinstallprompt` event (Chromium only) lets you show your own "Install" button.
- `display-mode: standalone` media query tells you whether you are running installed.

Docs: [MDN: PWA manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest) ·
[web.dev: Learn PWA](https://web.dev/learn/pwa) ·
[Next.js manifest convention](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/manifest)

**In EventSphere**

- Create `app/manifest.ts` (typed `MetadataRoute.Manifest`); Next serves it at `/manifest.webmanifest`
  and adds the `<link rel="manifest">` for you.
- Icons in `public/icons/` (192, 512, maskable-512) and an Apple touch icon.
- `viewport.themeColor` in [app/layout.tsx](../app/layout.tsx) (this project already has a theme
  system in `src/core/theme`; keep the manifest colors consistent with its tokens).
- CSP is report-only today, but when you enforce it later you need `manifest-src 'self'` and
  `worker-src 'self'`. Add them now so you do not forget.
- `start_url`: pick `/` or `/events`. Decide what a signed-in user should land on.

**Try it (no repo change).** Open any PWA (for example web.dev) → DevTools → **Application →
Manifest**. Read every field. Click "Install". Then open it in the installed window and run
`matchMedia('(display-mode: standalone)').matches` in the console.

**What I explain while building:** why each manifest field exists, how maskable icons are
cropped, how to read the Application → Manifest "Installability" warnings, and why we do not
guess `scope`.

**Done when:** Chrome shows the install icon on a production build; DevTools Manifest panel has
zero errors; installed app opens standalone with your theme color.

---

## Topic 2: Service worker fundamentals & lifecycle

**What it is.** A JavaScript file the browser runs in a separate thread, registered for a
**scope** (a URL prefix). It intercepts every `fetch` from pages in scope and can respond from
cache, from network, or from code you write. It is event-driven: it starts when needed and is
killed when idle, so **it cannot keep variables in memory**.

**Key concepts**

- Registration: `navigator.serviceWorker.register('/sw.js', { scope: '/' })`. Scope is limited
  by where the file is served, so `sw.js` must be at the root.
- **Lifecycle:** `install` (precache) → `waiting` (a new version waits for old tabs to close) →
  `activate` (clean old caches) → controlling clients. `skipWaiting()` and `clients.claim()` change
  this, and they have consequences for open forms (see Topic 10).
- Events: `install`, `activate`, `fetch`, `message`, `push`, `notificationclick`, `sync`.
- `event.waitUntil(promise)` keeps the worker alive until async work finishes. Forgetting it is
  the #1 beginner bug.
- HTTPS is required (localhost counts as secure).
- The page and worker talk through `postMessage` and `navigator.serviceWorker.controller`.
- A service worker **does not exist in `next dev` by default** here (see Topic 4), so you must test
  against `pnpm build && pnpm start`.

Docs: [MDN: Using Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers) ·
[web.dev: Service worker lifecycle](https://web.dev/articles/service-worker-lifecycle) ·
[MDN: Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

**In EventSphere.** This topic is conceptual first: we write one tiny hand-made worker
(`public/sw.js`, 15 lines, logs lifecycle events and answers one route) purely for learning,
then **delete it** when Serwist replaces it in Topic 4. The point is that you see the raw
lifecycle before a library hides it.

**Try it (no repo change).** In DevTools → **Application → Service Workers** on any PWA: click
"Update", "Unregister", tick "Update on reload" and "Offline". Open `chrome://serviceworker-internals`
and watch workers start and stop.

**What I explain while building:** each lifecycle event as it fires in the console, why a new
worker "waits", and the exact effect of `skipWaiting` vs `clients.claim`.

**Done when:** you can predict, without looking, what happens to open tabs when you deploy a new
`sw.js`.

---

## Topic 3: Caching strategies (PWA-3, PWA-4, PWA-5)

**What it is.** The Cache Storage API stores `Request → Response` pairs. A **strategy** decides,
per request type, who wins: cache or network.

| Strategy                 | Behavior                                      | Use in EventSphere                                           |
| ------------------------ | --------------------------------------------- | ------------------------------------------------------------ |
| **CacheFirst**           | Cache hit → return it; else network and store | `_next/static/*`, fonts, icons, event/speaker images (PWA-3) |
| **NetworkFirst**         | Network (with timeout) → fall back to cache   | Schedules, my agenda, event list (PWA-4)                     |
| **StaleWhileRevalidate** | Return cache now, refresh it in background    | Previously viewed event detail data (PWA-5)                  |
| **NetworkOnly**          | Never cache                                   | Auth, payments, votes, SSE, organizer APIs, all writes       |
| **CacheOnly**            | Cache only                                    | Rare; precached shell assets                                 |

**Precache vs runtime cache.** Precache = files known at build time, stored during `install`.
Runtime cache = responses stored as the user browses.

**Key concepts**

- Only `GET` can be cached. `POST/PUT/PATCH/DELETE` always go to the network.
- Expiration (max entries, max age) so storage does not grow forever.
- Opaque (cross-origin, no-CORS) responses and their padded storage quota.
- A cached API response is a **snapshot of its shape**: if the DTO changes after deploy and the
  Zod parse on the client rejects the old shape, the user sees an error (see Topic 10).
- Rule order matters: first matching rule wins, so `NetworkOnly` rules go first.

Docs: [web.dev: Offline cookbook](https://web.dev/articles/offline-cookbook) ·
[Workbox strategies](https://developer.chrome.com/docs/workbox/caching-strategies-overview) ·
[MDN: Cache](https://developer.mozilla.org/en-US/docs/Web/API/Cache)

**In EventSphere: the strategy table we will implement**

| Request                                                                                                                                                    | Strategy                       | Reason                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------- |
| `/_next/static/*`, fonts, `/icons/*`                                                                                                                       | CacheFirst + expiration        | Hashed, immutable                 |
| Event / speaker images (Vercel Blob, Strapi host)                                                                                                          | CacheFirst, size/age limited   | Large, rarely change              |
| `GET /api/events/slug/*`, `GET /api/events/[eventId]` (viewed)                                                                                             | StaleWhileRevalidate           | Instant, refreshed next time      |
| `GET /api/events` (list), session schedule, `GET /api/me/registrations`                                                                                    | NetworkFirst (3 s timeout)     | Fresh online, available offline   |
| `/api/auth/*`, `/api/me/payment*`, `/api/me/payment-methods`, `/api/webhooks/*`, `/api/cron/*`, `/api/organizer/*`, `/api/admin/*`, SSE stream, poll votes | **NetworkOnly** (placed first) | Sensitive, live or non-idempotent |
| Any write method                                                                                                                                           | NetworkOnly                    | Correctness                       |
| Page navigation with no cached copy                                                                                                                        | Offline fallback page          | Graceful degradation              |

> Check the real route names in `app/api/` before finalizing; the list above is the plan, not a
> verified inventory of every handler.

**Try it (no repo change).** In DevTools → Network → throttle "Offline"; load a PWA you have visited.
Then Application → **Cache Storage**: open each cache and read the keys.

**What I explain while building:** why each route got its strategy, a "what if I used the wrong
one" example (for example, CacheFirst on the registrations API shows another user's data), and how
to read Cache Storage to prove a rule works.

**Done when:** you can justify, for any new route, which strategy it gets and why.

---

# Block B: Offline

## Topic 4: Serwist in Next.js 16 (service worker for real)

**What it is.** Serwist is a Workbox-style toolkit that compiles your `sw.ts`, injects the list of
build files to precache (`self.__SW_MANIFEST`), and gives you strategy classes.

**The open question we must settle first.** Next 16 builds with **Turbopack** by default.
Serwist's older Next plugin was webpack-based. Before writing any config we read the current
Serwist docs (`@serwist/next` vs `@serwist/turbopack`) and decide: Turbopack-compatible package,
or build with the webpack flag. **I will not guess the config.** Your decision here is a good
learning moment: you will see how a framework's bundler change ripples into tooling.

Docs: [Serwist docs](https://serwist.pages.dev/docs) ·
[Next.js PWA guide](https://nextjs.org/docs/app/guides/progressive-web-apps) (also read the local copy
in `node_modules/next/dist/docs/01-app/02-guides/`)

**In EventSphere**

- `app/sw.ts` (the worker source) → compiled to `public/sw.js` (add to `.gitignore`).
- Registration component (client) mounted in the root layout, **production only**.
- `next.config.ts`: headers for `/sw.js` (`Cache-Control: no-cache`, so a new worker is
  always fetched) and the CSP additions from Topic 1.
- `/~offline` fallback route.
- Runtime caching table from Topic 3, `NetworkOnly` rules first.
- Pitfall specific to this repo: `cacheComponents` + partial prefetching mean navigations also
  request **RSC payloads** (not only HTML). We must test what the worker sees for a client-side
  navigation vs a hard reload, and decide what is cached. This is the least documented part, so
  we verify it in DevTools rather than assume.

**Try it.** Run the Next.js PWA guide example in a scratch folder (not this repo) if you want to
see the raw API, or just read the Serwist "getting started" page.

**What I explain while building:** every field of the `Serwist` constructor
(`precacheEntries`, `skipWaiting`, `clientsClaim`, `navigationPreload`, `runtimeCaching`,
`fallbacks`), why the worker is disabled in dev, and how `__SW_MANIFEST` is produced.

**Done when:** `pnpm build && pnpm start`, visit an event, tick **Offline** in DevTools, reload:
the event page and the schedule still render, and a never-visited page shows `/~offline`.

---

## Topic 5: Offline UX (PWA-2, ERR-3)

A service worker makes pages _load_ offline. The **UI** must still tell the truth.

**Key concepts**

- `navigator.onLine` and the `online` / `offline` events. Treat `onLine === true` as "maybe",
  because it only means "connected to a network", not "internet works".
- React Query: `networkMode` (default `online` pauses queries while offline), `refetchOnReconnect`,
  `onlineManager`. Decide per query what an offline user sees.
- **Disable, don't hide**: register, vote, pay and check-in buttons are disabled with an
  explanation, never silently fail.
- A "last updated" hint on cached data, so stale data is honest data.
- Next 16 also has an experimental `useOffline` hook (read
  `node_modules/next/dist/docs/01-app/02-guides/offline-support.md`). It is a complement for
  in-app retry UI, **not** a replacement for a service worker.

Docs: [MDN: Navigator.onLine](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) ·
[TanStack Query: Network mode](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode)

**In EventSphere**

- `src/core/network/use-online-status.ts` (hook) and an `OfflineBanner` in `src/core/ui/`,
  mounted in the app layout (`app/(app)/layout.tsx`, if it exists, or the root layout).
- `/~offline` page lists **recently viewed events** (small list in `localStorage` or IndexedDB,
  written when an event page is opened).
- [SchedulePage](../src/features/schedule/components/SchedulePage.tsx) (`/my-schedule`): show cached
  agenda + banner; the ICS export (`schedule-ics.ts`) is pure client code, so it keeps working offline.
- Disable writes while offline: registration button, poll vote, payment.
- Tests: Jest + RTL for the hook and banner (simulate `window.dispatchEvent(new Event("offline"))`).

**Try it.** Toggle DevTools Offline on a React Query app and watch queries pause and resume.

**What I explain while building:** the difference between "can't reach network" and "server
returned an error", why `onLine` lies, and how the banner, disabled buttons and cached data
combine into one consistent story.

**Done when:** offline, the banner shows, previously viewed events open, writes are disabled with
a reason, and going online refetches automatically.

---

## Topic 6: Auth & cache safety (the topic most tutorials skip)

A cache is shared by everyone who uses that browser. A bug here shows user A's data to user B.

**Key concepts**

- Service workers see cookies on same-origin requests, but they **cannot read httpOnly cookies**
  and should not try to.
- Never cache responses that differ per user unless the cache is cleared on logout.
- Access tokens expire in minutes. An offline user with a cached page has no valid token; when
  back online, the first request 401s and the existing refresh logic in
  [base-api.service.ts](../src/core/api-client/base-api.service.ts) takes over. Make sure the worker
  does not cache a 401 or cache the refresh call.
- Logout must clear runtime caches: the page sends `postMessage({ type: "CLEAR_USER_CACHES" })`
  to the worker, which calls `caches.delete(...)`. **Project rule: no `window.location` reload,
  even on logout.**
- Never precache authenticated pages.

Docs: [MDN: Cache.delete](https://developer.mozilla.org/en-US/docs/Web/API/Cache/delete) ·
[MDN: Client.postMessage / ServiceWorker messaging](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorker/postMessage)

**In EventSphere**

- User-specific GETs (`/api/me/*` agenda, registrations) go in a separate cache name that the
  logout flow clears.
- Public data (event list, event detail) can survive logout.
- A `useLogout` hook already exists in the auth feature; we add the `postMessage` there (read
  it first, then extend).
- Test: log in as user A, view agenda, log out, log in as B, go offline: B must not see A's data.

**What I explain while building:** which data is public vs personal and why that split decides
the cache names, and how to prove the clearing works in Cache Storage.

**Done when:** the A→B test above passes manually and as a Playwright test.

---

# Block C: Push notifications

## Topic 7: Push & Notifications: the concepts

Two different browser APIs that work together:

- **Notifications API**: _showing_ a notification (`registration.showNotification(title, options)`)
  and handling the click. Needs permission.
- **Push API**: _receiving_ a message from a server while the app is closed. Needs a service
  worker, a **subscription**, and permission.

**How a push travels**

1. Page asks permission (`Notification.requestPermission()`), **only after a user click**.
2. Page calls `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
3. The browser contacts its push service and returns a **`PushSubscription`**:
   `{ endpoint, keys: { p256dh, auth } }`. The endpoint is a unique URL for this browser profile.
4. Page sends the subscription to **your server**, which stores it against the user.
5. Later, your server encrypts a payload with the subscription keys, signs the request with your
   **VAPID private key**, and POSTs to the endpoint.
6. The push service wakes the browser, the browser starts your service worker and fires `push`.
7. Your handler calls `showNotification`. `userVisibleOnly: true` means you **must** show one.

**Key concepts**

- **VAPID** keys: a public/private key pair identifying your server to push services. The public
  key goes to the browser (`NEXT_PUBLIC_...` is fine, it is public by design); the private key is a
  server secret and never goes near client code.
- Payloads are encrypted end to end; the push service cannot read them.
- Payload size limit is small (about 4 KB). Send an id and a short title/body, not data.
- Subscriptions **expire or are revoked**: the push service answers `404/410`; you must delete that row.
- A user can have many subscriptions (phone + laptop). Model it as one-to-many.
- Permission states: `default`, `granted`, `denied`. After `denied`, you cannot ask again; show
  instructions instead.

Docs: [MDN: Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) ·
[MDN: Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API) ·
[MDN: showNotification](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification) ·
[VAPID, RFC 8292](https://datatracker.ietf.org/doc/html/rfc8292) ·
[web-push library](https://github.com/web-push-libs/web-push)

**In EventSphere** (design only in this topic)

- Which events produce a push? Candidates from the catalog: event reminder (NOTIF-1), registration
  confirmation (NOTIF-2), session updates (NOTIF-3), poll announcements (NOTIF-4), organizer
  announcements (NOTIF-6).
- Where does the user opt in? The existing `NotificationPreferences` component on `/notifications`
  is the natural home: a "Push on this device" switch plus per-type toggles.
- Note the `/notifications` page is still sample data; the **notifications table + SSE** work
  (NOTIF-5/7) should come before push, because push is a second delivery channel for the same rows.

**Try it.** On any page that has a service worker with a `push` handler (ours will, after Topic 9),
open DevTools → Application → **Service Workers** and type a test message in the **Push** box.
It fires a fake `push` event at the worker without any server, so you can build the handler
before the backend exists.

**What I explain while building:** the full 7-step flow with a log at each step, and what each
field of the subscription is for.

**Done when:** you can draw the 7-step flow from memory and say which parts run in the page, the
worker, your server, and the vendor.

---

## Topic 8: Push on the server (VAPID, subscriptions, sending)

Follows the repo's layering: route (HTTP only) → service → repository → Drizzle.

**Key concepts**

- Generate VAPID keys once (`npx web-push generate-vapid-keys`), keep them in env, validate them
  in [src/config/env.ts](../src/config/env.ts) with Zod like every other secret.
- `webpush.sendNotification(subscription, payload)` returns a `statusCode`; handle `404/410`
  (delete row) and retryable failures (retry via queue).
- Ownership: a user may only register/delete **their own** subscription.
- Idempotency: same `endpoint` registered twice must upsert, not duplicate.
- Sending is slow and can fail, so it belongs **in a background job**, not in the request that
  created the registration. We already have BullMQ + the `worker:email` pattern.

Docs: [web-push README](https://github.com/web-push-libs/web-push#readme) ·
[Drizzle: insert on conflict](https://orm.drizzle.team/docs/insert#on-conflict-do-update)

**In EventSphere: what we will add**

| File                                          | Purpose                                                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/db/schemas/push.schema.ts` + migration   | `push_subscriptions`: `id`, `user_id` (FK, cascade), `endpoint` (**unique**), `p256dh`, `auth`, `user_agent`, `created_at`, `last_used_at` |
| `src/features/push/server/push.repository.ts` | upsert / delete by endpoint / list by user (Drizzle only)                                                                                  |
| `src/features/push/server/push.service.ts`    | subscribe, unsubscribe, `sendToUser(userId, payload)`, prune on 404/410                                                                    |
| `src/features/push/schemas/push.schema.ts`    | Zod: subscription body (`endpoint` URL, keys), payload                                                                                     |
| `app/api/me/push-subscriptions/route.ts`      | `POST` subscribe, `DELETE` unsubscribe (auth + ownership)                                                                                  |
| `scripts/push-worker.ts` + `pnpm worker:push` | BullMQ consumer that sends pushes                                                                                                          |
| notifications service (NOTIF work)            | after inserting a notification row, enqueue a push job if the user has an active subscription and the type enabled                         |

Security checklist (from `backend-security`): VAPID private key server-only, no subscription keys
in any response DTO, rate-limit the subscribe route, validate that `endpoint` is an `https` URL,
never log the keys.

**What I explain while building:** why `endpoint` is the natural unique key, why we prune on 410,
why sending is queued, and how a failure is reported without leaking the subscription (Sentry-safe).

**Done when:** `curl`/Postman subscribe works, a row appears, and a manual `sendToUser` call from a
script shows a notification in the browser.

---

## Topic 9: Handling push in the service worker + the UI

**Key concepts**

- `self.addEventListener("push", e => e.waitUntil(self.registration.showNotification(...)))`.
- `notificationclick`: close it, then `clients.matchAll({ type: "window" })`; focus an open tab
  and navigate it, or `clients.openWindow(url)`. The URL comes from the payload and **must be
  validated as same-origin** before opening.
- Notification options: `body`, `icon`, `badge`, `tag` (replaces a previous notification with the
  same tag, which is useful for "poll updated"), `data`, `actions`.
- If the app is **focused**, skip the OS notification and let SSE update the bell instead
  (avoid double notifying).
- Permission UX: explain value first, ask on click, handle `denied`, offer unsubscribe.
- `pushsubscriptionchange`: browsers can rotate a subscription; re-subscribe and update the server.

Docs: [MDN: notificationclick](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/notificationclick_event) ·
[MDN: Clients.openWindow](https://developer.mozilla.org/en-US/docs/Web/API/Clients/openWindow) ·
[MDN: PushManager.subscribe](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe)

**In EventSphere**

- Add the `push` and `notificationclick` handlers to `app/sw.ts` (Serwist lets you add your own
  listeners next to `serwist.addEventListeners()`).
- `src/features/push/hooks/use-push-subscription.ts`: state machine
  (`unsupported | denied | idle | subscribed`), `subscribe()`, `unsubscribe()`.
- `PushToggle` component inside `NotificationPreferences`.
- Payload shape: `{ title, body, url, tag, notificationId }`, Zod-validated in the worker too
  (a malformed payload must still show a generic notification, because `userVisibleOnly`
  requires one).
- Click target examples: reminder → `/events/<slug>`, registration → `/my-tickets`,
  session update → `/my-schedule`.

**What I explain while building:** the worker's lifetime during a push (why `waitUntil`), how
click routing finds an existing tab, and how SSE and push avoid duplicates.

**Done when:** close the tab, trigger a notification from the server, see the OS notification,
click it, and land on the right page already signed in.

---

# Block D: Ship it

## Topic 10: Updates and versioning

- A new deploy produces a new `sw.js`; the browser checks for changes on navigation (and at
  least every 24 h), so we serve `sw.js` with `Cache-Control: no-cache`.
- With `skipWaiting: true`, a new worker takes over immediately, which can break an open
  checkout or form mid-step. Prefer an **update prompt**: a toast "New version available: Refresh"
  that sends `postMessage({ type: "SKIP_WAITING" })`, then reloads **that** tab on `controllerchange`.
  (This is the one place a controlled reload is acceptable; the project rule is about logout
  and navigation, so we will confirm it with you before doing it.)
- Stale API shape: cached JSON from an old deploy fails Zod parsing. Bump the runtime cache
  name when DTOs change, or treat `INVALID_RESPONSE` as "refresh needed".
- `cleanupOutdatedCaches` removes old precache versions.

Docs: [web.dev: Handling service worker updates](https://web.dev/articles/service-worker-lifecycle#updates)

**Done when:** you can deploy v2 while a tab on v1 is open and the user sees the prompt instead
of a broken page.

## Topic 11: Testing and Lighthouse (PWA-1 to 5)

- **DevTools**: Application → Manifest, Service Workers, Cache Storage; Network → Offline.
- **Lighthouse** (DevTools → Lighthouse): installability checks and the performance/accessibility
  targets from the spec (90+).
- **Jest + RTL**: online-status hook, offline banner, push hook state machine (mock
  `navigator.serviceWorker` and `Notification`), strategy-selection helper if we extract the
  route matchers as pure functions (recommended: easy to test).
- **Playwright** (not set up yet; TEST-2): `context.setOffline(true)` after visiting an event;
  logout-clears-cache test; service workers are supported in Chromium tests. Push is hard to
  automate end to end, so we test the subscribe API and the worker handler logic separately.
- Run everything against a **production build**.

Docs: [Playwright: offline](https://playwright.dev/docs/api/class-browsercontext#browser-context-set-offline) ·
[Lighthouse docs](https://developer.chrome.com/docs/lighthouse/overview)

## Topic 12: Platform limits and optional extras

- **iOS/Safari**: web push works only for the app **installed to the home screen** (iOS 16.4+);
  no `beforeinstallprompt`, so show manual "Share → Add to Home Screen" instructions
  (the Next.js guide has a sample). Storage can be evicted. Document this in the technical docs.
- **Background Sync** (Chromium only) could queue offline writes such as check-ins; the skill
  says no write queueing in this POC unless we opt in. Our check-in design is "awaited,
  non-blocking" with retry, so treat Background Sync as a **stretch goal after all mandatory
  requirements pass** (no BONUS work before then).
- **App badge, shortcuts, share target**: small manifest/API extras, optional.

---

## 3. File map (everything this guide plans to add)

```
app/manifest.ts                          Topic 1  manifest
app/sw.ts                                Topic 4  worker source (compiled to public/sw.js)
app/~offline/page.tsx                    Topic 4/5 offline fallback (check route naming works with the App Router)
app/api/me/push-subscriptions/route.ts   Topic 8  subscribe / unsubscribe
public/icons/*                           Topic 1  192, 512, maskable, apple-touch
src/core/pwa/register-sw.tsx             Topic 4  production-only registration
src/core/pwa/clear-caches.ts             Topic 6  postMessage helper for logout
src/core/pwa/sw-routes.ts                Topic 3  pure route matchers + strategy choice (unit-testable)
src/core/network/use-online-status.ts    Topic 5
src/core/ui/OfflineBanner.tsx            Topic 5
src/core/pwa/InstallPrompt.tsx           Topic 1  beforeinstallprompt + iOS instructions
src/db/schemas/push.schema.ts            Topic 8  + migration
src/features/push/{server,schemas,hooks,components,__tests__}   Topics 7–9
scripts/push-worker.ts                   Topic 8  BullMQ consumer, `pnpm worker:push`
next.config.ts                           Topics 1/4 headers for /sw.js, CSP worker-src/manifest-src
```

## 4. Requirement mapping

| ID                          | Topic(s) | Acceptance (short)                                                          |
| --------------------------- | -------- | --------------------------------------------------------------------------- |
| PWA-1 Installable           | 1, 4     | Manifest valid, install prompt works on a production build                  |
| PWA-2 Offline mode          | 4, 5     | Viewed pages render offline; banner; `/~offline` for unseen pages           |
| PWA-3 Cached assets         | 3, 4     | Static assets and images served from cache (CacheFirst)                     |
| PWA-4 Cached schedules      | 3, 4, 6  | Schedule/agenda available offline, never across users                       |
| PWA-5 Viewed event data     | 3, 5     | Previously viewed event detail loads offline (SWR)                          |
| ERR-3 Network interruptions | 5        | Clear offline state; writes disabled with reason; auto-refetch on reconnect |
| NOTIF-5 Real-time (SSE)     | 3, 7     | SSE route is `NetworkOnly`; push complements it, not replaces it            |

## 5. Pitfalls checklist (all topics)

- Testing in `next dev`, then concluding "offline does not work" (worker is production-only).
- A broad cache rule above the `NetworkOnly` rules → caches login or votes.
- Forgetting `event.waitUntil` in `install`, `activate`, `push`.
- `sw.js` itself cached by the browser/CDN → users stuck on an old worker.
- Asking for notification permission on page load (browsers penalize it; ask on click).
- Not deleting `404/410` subscriptions → endless failing sends.
- VAPID private key in client bundle, or subscription keys in an API response.
- Opening an unvalidated `url` from a push payload on click.
- Not clearing personal caches on logout.
- Assuming iOS behaves like Android.

## 6. Proposed new requirement IDs (not in the catalog yet)

Same approach as `NOTIF-7 (added)`. If you agree, I add them to the catalog and the spec-drift
table:

| Proposed ID | Requirement                                                                           |
| ----------- | ------------------------------------------------------------------------------------- |
| PWA-6       | Custom install prompt (Chromium) + iOS instructions                                   |
| PWA-7       | Update prompt when a new version is deployed                                          |
| PUSH-1      | Subscribe / unsubscribe a device (VAPID, `push_subscriptions`, ownership)             |
| PUSH-2      | Server sends push for reminders, registration, session updates, polls, announcements  |
| PUSH-3      | Push shown with the tab closed; click opens the right page; focused app uses SSE only |
| PUSH-4      | Dead subscriptions (404/410) are pruned; per-type opt-out                             |

## 7. Glossary

- **Scope**: the URL prefix a service worker controls.
- **Precache**: files stored during `install`, known at build time.
- **Runtime cache**: responses stored as the user browses.
- **Opaque response**: cross-origin response you cannot inspect; costs extra quota.
- **VAPID**: key pair that proves which server is sending pushes.
- **Subscription**: `{endpoint, p256dh, auth}` identifying one browser profile for push.
- **Push service**: the browser vendor's relay (FCM, Mozilla, Apple) that delivers pushes.
- **Standalone**: display mode where the installed app has no browser UI.

## 8. Suggested first step

Start with **Block A (Topics 1–3)**. It needs no new dependencies and no database work, and it
makes every later topic easier to understand.

**Do you want to implement Block A yourself (Learn mode) or should I implement it (Build mode)?**
You can also split it per topic (for example, you write the manifest, I walk you through the
service worker).
