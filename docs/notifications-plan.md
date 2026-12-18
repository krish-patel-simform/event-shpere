# Notifications: design and phase plan

Covers NOTIF-1 to NOTIF-7 and ORG-3 (see `docs/requirements-catalog.md`). Build **one channel at a
time, email last**; each phase ends in something that works and is tested. Update the tracker
(bottom) after every phase.

## 1. What exists today (updated 2026-12-18)

| Piece                                                            | State                                                                                                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Notification tables (`notifications`, `push_subscriptions`)      | Built, migration 0025 applied, schema tests passing                                                                                      |
| `/notifications` page: list, filters, mark read, page numbers    | Built on the **real API** (sample data removed), tested                                                                                  |
| In-app queue, worker, per-channel dead letter queue (Redis)      | Built: the queue carries only `{notificationId}`; the worker bumps a Redis counter; failed jobs end in `notification-in-app-dead-letter` |
| Live delivery (SSE `GET /api/me/notifications/stream`)           | Built: reads the counter each second, reads Postgres only when it changed; bell badge and popup update live                              |
| Bell + popup (`NotificationBell`, `NotificationToasts`)          | Built: unread badge, up to 3 popups, 8 s auto-close, one link per notification                                                           |
| Producers                                                        | In-app and push for all 11 types (event announcements included)                                                                          |
| Single-ticket page `/my-tickets/[eventId]`                       | Built: opened from the ticket notifications and from the paid confirmation screen                                                        |
| Email queue + worker (BullMQ, Redis), `scripts/email-worker.ts`  | Built (auth emails); the same script now also runs the in-app worker and both dead letter cleanups                                       |
| Email dead letter queue (Redis) + admin screen                   | Built, but job data sits in Redis in plaintext (one-time links)                                                                          |
| Serwist PWA                                                      | Built, no `push` handler yet                                                                                                             |
| Push: subscribe API, worker handlers, enable card, queue, sender | Built (Phase 4, steps 4a to 4e); not yet checked by hand in a real browser                                                               |
| Email channel for notifications, announcements                   | **Built for urgent announcements only** (the other four types are deferred, Phase 7)                                                     |

## 2. The situation matrix (the product rules)

The channels for each situation are **fixed by this table**, not chosen by the user. That is why
there are no per-user preference tables in this plan. (The static "Delivery preferences" card was
removed from the page on 2026-12-18 because it was not built; add it back only with a real API.)

**This table is the single source of truth for which channel each situation uses** (the owner's
own wording; do not ask for it again). The code mirrors it in `notification-registry.ts`
(`channelsFor`), tested row by row.

| Situation                              | `type`                   | In-app | Push |          Email          | Why                                                                                                         |
| -------------------------------------- | ------------------------ | :----: | :--: | :---------------------: | ----------------------------------------------------------------------------------------------------------- |
| Forgot password → reset link           | _(not a notification)_   |   —    |  —   |         ✅ only         | not logged in, email is the only way to reach them                                                          |
| Password changed                       | `password_changed`       |   ✅   |  —   |           ✅            | security — they must know even if they never open the app again                                             |
| Registered for an event (free or paid) | `registration_confirmed` |   ✅   |  ✅  |           ✅            | needs to survive in their inbox for check-in day                                                            |
| Payment failed                         | `payment_failed`         |   ✅   |  ✅  |            —            | happens mid-checkout, they're already looking at the screen                                                 |
| Refund processed                       | `refund_processed`       |   ✅   |  —   |           ✅            | financial record, but not urgent-right-now                                                                  |
| Registration cancelled                 | `registration_cancelled` |   ✅   |  ✅  |            —            | _(updated — added push)_ they should know right away, but it's not a record they need to dig up later       |
| **Checked in at the event**            | `checked_in`             |   ✅   |  ✅  |            —            | _(new)_ confirms the scan/check-in worked, matters right then, nothing to keep long-term                    |
| Event cancelled by organizer           | `event_cancelled`        |   ✅   |  ✅  |           ✅            | rare, high-impact, must reach them even offline                                                             |
| Session time/hall changed              | `session_updated`        |   ✅   |  ✅  |            —            | happens often — email would spam                                                                            |
| Session cancelled                      | `session_cancelled`      |   ✅   |  ✅  |            —            | same reasoning                                                                                              |
| Organizer posts an announcement        | `announcement`           |   ✅   |  ✅  | only if marked "urgent" | normal announcements are push+in-app; organizer can flag one as urgent to also email everyone (`is_urgent`) |
| Poll opened during a session           | `poll_opened`            |   ✅   |  ✅  |            —            | only matters for a few minutes, irrelevant later                                                            |

Quick reference:

- **Push is used for (9 types):** `registration_confirmed`, `payment_failed`,
  `registration_cancelled`, `checked_in`, `event_cancelled`, `session_updated`,
  `session_cancelled`, `announcement`, `poll_opened`.
- **Never pushed:** `password_changed`, `refund_processed`, and the forgot-password email.
- **Email is used for:** `password_changed`, `registration_confirmed`, `refund_processed`,
  `event_cancelled`, and `announcement` only when urgent (plus the forgot-password email, which is
  an auth email, not a notification row).
- **In-app:** every notification row, always.

(The agenda reminder was dropped. NOTIF-1 "event reminders" therefore needs a decision: remove it
from the catalog or add a `reminder` row to this matrix. Decide before Phase 7.)

## 3. Decisions

1. **Three channels, built one at a time: in-app, then push, then email.** Each has its own queue
   and worker so one channel failing never blocks another: `notification-in-app`,
   `notification-push`, and the **existing** `email` queue (new job name `notification-email`).
2. **Routing is a pure function of the matrix**: `channelsFor(type, { isUrgent }) → channel[]`,
   in one file (`notification-registry.ts`), unit tested row by row. No database involved.
3. **Postgres holds the content; queues carry only ids.** A job is `{ notificationId }` (plus the
   channel, which is the queue). The worker loads title/body/address from Postgres at send time.
4. **Nothing sensitive on the wire.** No title, body, email address or push key in Redis, logs,
   dead letters, the admin screen or Sentry. Ids and a short error code only.
5. **Typed foreign keys, no jsonb**: `event_id`, `session_id`, `registration_id`, `payment_id`,
   `refund_id`, `poll_id`, each nullable with `ON DELETE SET NULL`; which one a type fills is a code rule
   (service + tests). The "Open" link is derived from the type + FK in code, so there is no stored URL
   to go stale or point off-site.
6. **Per-channel state is minimal**: in-app = the row itself (`read_at`), push = `push_sent_at`,
   email = `email_sent_at` (added in the email phase). A job that fails for good is parked in its
   channel's **own dead letter queue in Redis**: `notification-in-app-dead-letter`,
   `notification-push-dead-letter`, and for email the EXISTING `email-dead-letter`. **There is no
   dead letter table**: a delivered job is removed from Redis at once, a dead letter is a job that
   waits there for an admin, and Postgres keeps only the notification itself.
7. **Idempotent producers without a dedupe column**: `notify()` is called only when the state change
   really happened (inside the same transaction as the registration / payment / refund update).
   A redelivered Stripe webhook is already stopped by `stripe_webhook_events`, and a double click
   by the registration's own unique constraint, so neither reaches `notify()` twice.
8. **Enqueue after commit** (`notificationService.dispatch`, never inside the transaction, never
   throws). In-app needs no sweeper: a lost doorbell only delays the live push, and the stream
   reads Postgres at least every 20 s. Push (`push_sent_at IS NULL`) will need one in its phase. A
   fixed job id makes a double enqueue harmless.
9. **SSE** (Redis pub/sub for the live signal; the event id is the notification's `created_at` +
   `id`, so a reconnect with `Last-Event-ID` replays what was missed from Postgres).
10. **Push** is Web Push with VAPID (`web-push`, **not installed yet**: read its docs first).
11. `type` is a **pg enum** (as you specified); adding a type later = a migration (`ALTER TYPE …
ADD VALUE`). `category` is not stored: derived from the type in code.

## 4. Schema

Exactly your schema (`src/db/schemas/notifications.schema.ts`, migration
`drizzle/0025_green_lockjaw.sql`, applied 2026-12-17). No table is planned beyond these two.

### `notifications` (one row per person per notification)

| Column                     | Type                          | Rules                                                       |
| -------------------------- | ----------------------------- | ----------------------------------------------------------- |
| `id`                       | uuid                          | PK                                                          |
| `user_id`                  | uuid FK `users`               | not null, cascade                                           |
| `type`                     | enum `notification_type`      | not null: the 11 types above                                |
| `title`                    | text                          | not null, not blank                                         |
| `body`                     | text                          | nullable                                                    |
| `event_id`                 | uuid FK `events`              | nullable, set null                                          |
| `session_id`               | uuid FK `sessions`            | nullable, set null                                          |
| `registration_id`          | uuid FK `event_registrations` | nullable, set null                                          |
| `payment_id`               | uuid FK `payments`            | nullable, set null                                          |
| `refund_id`                | uuid FK `refunds`             | nullable, set null                                          |
| `poll_id`                  | uuid FK `polls`               | nullable, set null: `poll_opened` links to that poll        |
| `is_urgent`                | boolean                       | not null, default false, only meaningful for `announcement` |
| `read_at`                  | timestamptz                   | nullable                                                    |
| `push_sent_at`             | timestamptz                   | nullable                                                    |
| `created_at`, `updated_at` | timestamptz                   | standard                                                    |

Indexes: `(user_id, created_at desc)` for the list; partial `(user_id) WHERE read_at IS NULL` for
the unread badge.

Open points to settle in Phase 6 (no schema change needed yet): `announcement` is addressed to an
event's attendees, so it will fill `event_id`; `poll_opened` fills `poll_id` (and may also set
`session_id`), even though the table above lists `event_id` only for the cancel type.

### `push_subscriptions` (one row per device)

As you specified: `id`, `user_id` (cascade), `endpoint` (unique), `p256dh`, `auth`, `user_agent`,
`last_used_at`, `disabled_at`, `created_at`, `updated_at`.
`endpoint`, `p256dh` and `auth` are secrets (anyone holding them can push to that browser): never
returned by an API, never logged. (Encrypting `p256dh`/`auth` with `token-crypto` is an optional
hardening for Phase 8; the columns would not change.)

### Dead letter queues (Redis only, no table)

One per channel, each next to its own queue, with no worker: a job that used all its attempts is
copied there as `{ notificationId, channel, errorCode, attempts, originalJobId, failedAt }` and then
removed from its own queue. `errorCode` is a short code from a closed list (`REDIS_UNAVAILABLE`,
`TIMEOUT`, `INVALID_JOB`, `UNKNOWN`), never the raw message. It holds **no title, body, address or
endpoint**. A retry (Phase 5, built) puts the same notification id back in its channel's queue; the worker
re-reads the content from Postgres. A waiting job never expires by itself, so the worker removes
dead letters older than 7 days every hour.

## 5. Architecture

```
producer (registration service, Stripe webhook, event/session service, poll service, announcement)
   │  notificationService.notify({ type, userIds, event/session/... ids, isUrgent })
   ▼
channelsFor(type, isUrgent)            ← the matrix, pure function
   ▼  one transaction (the same one that changed the registration / payment): INSERT notifications
after commit: enqueue { notificationId } per channel
   ├─► notification-in-app ─► worker: Redis PUBLISH notif:user:<id> ─► SSE route ─► open tabs
   ├─► notification-push   ─► worker: web-push to active subscriptions ─► set push_sent_at;
   │                                   404/410 ⇒ set disabled_at
   └─► email (existing)    ─► worker: Resend, idempotency key = notificationId  (LAST phase)
failed after N attempts ─► that channel's own dead letter queue in Redis (ids + error code only), then removed from its queue
```

Layering: route → service → repository → db; Zod on every request and response; DTOs, never rows;
a person reads and marks only their own rows (another person's id answers 404).

## 6. Phases

One phase at a time. Mentor workflow per phase: explain, you choose Learn or Build, review.

### Phase 0: Design (this document)

### Phase 1: Schema and migration

- `notifications.schema.ts` holds the tables of section 4 (enum `notification_type`,
  `notifications`, `push_subscriptions`, relations, two indexes).
  **Done 2026-12-17, typecheck green.**
- Migration `0025_green_lockjaw.sql` generated and applied (creates the enum, both tables, 8 FKs,
  3 indexes). **Done 2026-12-17.** Still to commit together with the schema.
- Schema test `src/db/schemas/__tests__/notifications.schema.test.ts`, 13 tests passing
  (**done 2026-12-17**) (like `calendar.schema.test.ts`): table and column names, the enum values, the
  `is_urgent` default, `ON DELETE` rules of the FKs.
- Done when: migration committed with the schema, tests green, `pnpm db:studio` shows the tables.

### Phase 2: In-app channel, part 1: the inbox (no queue)

**Built 2026-12-17 (Build mode). Typecheck, lint and the whole suite pass (10,104 tests).**
Decisions taken while building: a "category" is just the notification **type** (the filter is
`all` | `unread` | one of the 11 types, one tab each); the list uses the project's normal
**page / pageSize / total** pagination (not a cursor).

- Done: `notification-registry.ts` (the matrix: `channelsFor`, labels), `notification-types.ts`
  (icon + tone), `notification-action.ts` (the "Open" link, derived from type + linked row, never
  stored), `notification.repository.ts` (every query has `WHERE user_id`), `notification.service.ts`
  (`notify()` with an optional transaction, `listMine`, `unreadCount`, `markRead`, `markAllRead`),
  DTO, Zod schemas.
- Done: routes `GET /api/me/notifications`, `GET …/unread-count`, `PATCH …/[id]/read` (204; someone
  else's id = 404), `POST …/read-all`. Permission `NOTIFICATION_VIEW`, rate limits user-read /
  user-write, never cached.
- Done: API service, 4 hooks (one per file), the page on real data (skeleton / empty / error, a
  tab per type, numbered pages), `NotificationBell` with the unread badge in the shell. The old
  sample data was removed. (The Static "Delivery preferences" card built here was removed later,
  on 2026-12-18.)
- Done: first producer. A **free** ticket writes `registration_confirmed` inside the `register()`
  transaction (no registration without its notification, and the other way round).
- Done (2026-12-17): the **paid** ticket. `payment-settlement.service.ts` (shared by the Stripe
  webhook and the "ask Stripe" sync) calls `notify()` in its `confirm` case, in the same
  transaction, right after `registerAfterPayment`. That case is reached only when the ticket
  really flips to `registered`, so a redelivered webhook (event id already seen) or a repeat sync
  writes nothing. Tests cover: webhook, sync, duplicate delivery, refund / duplicate payment /
  amount mismatch (no "registered" message), and a failed notify rolling the ticket back. A paid
  **session seat** sends nothing: it is not a situation of the matrix and has no event
  registration to link.
- Not tested against a real database: the repository (no integration test yet; verify by hand, see
  the walkthrough). Catalog statuses (NOTIF-7, NOTIF-2) are updated after you verify.
- Done when: registering for a free event shows a notification and badge on the next page load;
  another user cannot read or mark it; double submit creates one row.

### Phase 3: In-app channel, part 2: queue, worker and live SSE (NOTIF-5)

Follows the pattern the live polls already use (`app/api/sessions/[sessionId]/polls/stream/route.ts`,
`poll-change-signal.ts`, `usePollsStream.ts`): a Redis **change counter**, not Redis pub/sub.

**Built 2026-12-17 (Build mode). Typecheck, lint and the whole suite pass (10,226 tests).**
Not yet run against a real Redis and browser: see "How to verify" below.

- Queue `notification-in-app` (3 attempts, exponential backoff 5 s, a delivered job removed at
  once). Job data = `{ notificationId }` only, validated with a strict Zod schema (extra fields
  refused: content must never travel in a job). Fixed job id `in-app-<id>`.
- Worker (`notification-in-app.worker.ts`): loads who the notification is for and bumps that
  person's doorbell, the Redis counter `notifications:version:user:<id>`. It never reads content.
  **One worker script for everything**: it was added to the existing `scripts/email-worker.ts`
  (`pnpm worker:email`), which now starts the email worker and the in-app worker.
- **Failure flow:** after the last attempt the worker saves the job in `notification-in-app-dead-letter`
  (ids, channel, a code from a closed list, attempts) and only then removes it from the in-app queue.
  No table, no migration. Old dead letters are cleaned after 7 days, every hour.
- `notificationService.dispatch()` adds the in-app jobs AFTER the commit and never throws. The free
  registration (`register()`) and the paid ticket (`settleSucceeded`, webhook and sync) call it
  once their transaction has committed.
- `GET /api/me/notifications/stream` (`maxDuration = 60`, ends itself at 55 s): access is checked
  before the stream starts; sends `retry: 3000` and the id it continues after; every second reads
  the one counter; only when it moved (or every 20 s, or when Redis cannot answer) it reads
  Postgres for what arrived after the last notification it sent (the position is decided by
  Postgres from the row, not from a JavaScript date), and sends each as `event: notification` with
  the DTO and the new unread count (Zod-validated). A heartbeat `: ping` otherwise. `Last-Event-ID`
  resumes after the last notification the browser got.
- Client: ONE `useNotificationsStream` hook, mounted in `NotificationBell` (top bar, signed-in
  people only). It Zod-parses each message, sets the unread count and re-reads the list; reads both
  again on every (re)connection; and, if the browser gives up on the stream (a 401 after the login
  token expired), opens a new connection up to 5 times with a longer wait each time.
- Dropped from the first plan: the sweeper (an in-app notification is already in Postgres, so a
  lost doorbell only delays the live push), and a separate `scripts/notification-worker.ts`.
- Known edge: a person with NO notification at all who gets their first one in the 3 s gap
  between two streams sees it after the reconnect's re-read, not live.
- **How to verify:** run `pnpm dev` and `pnpm worker:email` (needs Redis). Open `/notifications` in
  two tabs, register for a free event in one: the other's bell and list update within about 2 s.
  Stop the worker and register again: the notification still appears on the next page load, and
  live once the worker is back (the job waits in the queue). Make `findOwner` fail on purpose
  3 times to see the job land in `notification-in-app-dead-letter` (Redis keys `bull:...`).

### Phase 4: Push channel (NOTIF-5 on closed tabs)

Which situations use push: see the matrix in section 2 (9 types; never `password_changed` or
`refund_processed`).

**Progress (2026-12-18), built in sub-steps 4a to 4e:**

- **4a Foundations, done:** `web-push` 4.0.0 (ESM only, named exports; loaded with `import()` at the
  first send so other features and Jest never load it), VAPID env vars (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, all optional), `web-push.gateway.ts` (one send, five
  results: `sent`, `gone`, `retry`, `fatal`, `not_configured`).
- **4b Subscribe API, done:** `GET` / `POST /api/me/push-subscriptions`, `DELETE …/[id]`; keys
  checked by shape; upsert by endpoint (a device follows whoever signs in on that browser); the API
  never returns the address or keys.
- **4c Service worker, done:** `push` and `notificationclick` in `app/sw.ts`; the pure helpers
  (`src/core/pwa/push-payload.ts`) check the message and only open same-origin paths.
- **4d Browser subscribe and UI, done:** `core/pwa/push-device.ts` (permission, `pushManager.subscribe`,
  remembered device id), `PushNotificationsCard` on `/notifications`, logout removes this browser's
  device first. The static "Delivery preferences" card was removed.
- **4e Delivery, built (tested; your manual check is left):**
  - `notification-push` queue (5 attempts, 10 s exponential backoff, job `push-<id>`) and
    `notification-push-dead-letter`. The queue and worker set-up that in-app and push share is in
    `notification-channel-queue.ts` and `notification-channel-worker.ts` (the in-app files now use
    them, behaviour unchanged).
  - `dispatch()` queues in-app and push after the commit, each channel on its own, never throwing.
  - The processor (`notification-push.worker.ts`): reads the notification from Postgres, skips it
    when it is gone, already pushed, a type without push, or the person has no device; sends the same
    message to every active device; accepted → `last_used_at`; 404/410 → `disabled_at`; at least one
    accepted → `push_sent_at` stamped and done (no throw, so nobody gets it twice); none accepted →
    a retryable error (429 or 5xx) or an unrecoverable one (rejected, not configured: straight to the
    dead letter queue).
  - Closed error codes added: `PUSH_RATE_LIMITED`, `PUSH_PROVIDER_UNAVAILABLE`, `PUSH_REJECTED`,
    `PUSH_NOT_CONFIGURED`. Errors carry only the code, never an address or a reply.
  - `pnpm worker:email` now also starts the push worker and its dead letter cleanup.
  - The device API's service cannot read a device's address or keys (its repository type omits those
    methods); only the push worker can.
  - **Lesson:** the worker runs under Node with the `react-server` condition, where a React component
    barrel cannot load. `notification-action.ts` therefore imports other features' `routes.ts`
    files (pure path builders), not their `index.ts`; a test guards it.
  - **How to verify:** build and start the app (`pnpm build && pnpm start`) and run `pnpm worker:email`
    with Redis. Enable push on this device, close the tab, then register for a free event from another
    browser: the OS notification arrives and its click opens the ticket. Remove the site's
    notification permission, trigger another one: the device ends up with `disabled_at` set. Set a
    wrong `VAPID_PRIVATE_KEY` and trigger one: the job lands in `notification-push-dead-letter` as
    `PUSH_REJECTED` after one attempt.
  - Not built: the sweeper for a lost push job (Phase 8; the in-app copy is the record).

Original checklist:

- Install `web-push`; VAPID keys; validated env vars (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT`), public key only to the client.
- `POST /api/me/push-subscriptions` (upsert by `endpoint`, encrypt keys, Zod, rate limit),
  `DELETE …/:id`. Never log or return keys.
- Serwist worker: `push` event shows title/body, `notificationclick` opens the derived link.
  Read `docs/pwa-implementation-plan.md` and the `pwa-offline` skill.
- Queue `notification-push` + worker: send to every active subscription; success stamps
  `last_used_at` and `push_sent_at`; `404/410` stamps `disabled_at`; `429/5xx` retries with backoff.
- UI: "Enable push on this device" (permission asked on a click, never on load) + device list.
- Done when: a notification reaches a real browser with the tab closed, and a dead subscription is
  disabled automatically.

### Phase 5: Dead letter queues (safe, id-only)

**Built 2026-12-18 (Build mode). Typecheck, lint and the whole suite pass; left: your manual check.**

- **Permission** `NOTIFICATION_FAILURE_MANAGE` (admin only, `docs/permissions.md` #60). It is a new
  code, so **run `pnpm db:seed`** once to put it in the database and give it to the admin role.
- **API** (`app/api/admin/notification-dead-letters/`): `GET` (list, `?channel=in_app|push`, page
  and page size), `DELETE .../[channel]/[notificationId]` (discard, 204), `POST .../retry`. A dead
  letter is identified by its channel (each channel has its own queue) plus the notification id.
- **Server** (`features/notifications/server/`): `notification-dead-letter.repository` (the only code
  that reads the two queues: a merged, newest-first page; find one; remove; queue a retry),
  `notification-dead-letter.service` (`list`, `retry`, `discard`), `notification-dead-letter.dto`
  (copies named fields only). The list adds each notification's TYPE with one query by ids
  (`notificationRepository.findTypes`); no title or body is ever read.
- **Retry**: the delivery goes back into ITS channel's queue with the same job id and ONE attempt
  (`createChannelQueue(...).enqueueRetry`), then the dead letter is removed (queued first, removed
  second, so a failure in between loses nothing). A double click queues once. A failed leftover with
  that id is cleared first. 404 if it is not in the queue; 409 `NOTIFICATION_NOT_FOUND` if the
  notification was deleted since (nothing to deliver; the admin discards it).
- **UI**: `/admin/notification-failures` (menu: Admin, "Notification failures"): channel filter,
  one row per dead letter (type, id, channel, reason with what to do, attempts, time, removal date),
  Retry and Discard (with a confirmation). The words for each error code are in
  `utils/notification-failure-display.ts`.
- **Check by hand**: stop the worker's connection to the push service (for example put a wrong
  `VAPID_PRIVATE_KEY` on the worker only), send a push, wait for the attempts to run out, open the
  page, fix the key, press Retry, and watch the push arrive. Then search Redis for a title: nothing.

The dead letter queues themselves exist from Phase 3 (in-app) and Phase 4 (push): one Redis queue
per channel, ids and a code only, no table. This phase is the **admin side**:

- Add the push error codes to the closed list (`PUSH_GONE`, `PUSH_RATE_LIMITED`,
  `PUSH_PROVIDER_5XX`, …). Raw messages are never stored.
- Admin API (permission-gated, reuse the pattern of the email-failures screen, which reads the
  existing `email-dead-letter` queue): list, retry and discard the in-app and push dead letters.
  A retry puts the same notification id back in its channel's queue with a fixed job id and one
  attempt, so a double click queues once, and removes the dead letter.
- Admin UI: id, type, channel, code, attempts, time; **never** content.
- Done when: a forced failure ends in the channel's dead letter queue with ids only, an admin
  retry delivers it, and a search of Redis finds no title, body, address or endpoint.

### Phase 6: Producers (one situation at a time)

**Built 2026-12-17 (Build mode), in-app only, every type except `announcement`. Typecheck, lint and
the whole suite pass (10,292 tests).** Every producer follows the same rule: `notify()` /
`notifyMany()` inside the transaction of the change it is about, `dispatch()` after the commit
(never throws), and a test for "a repeat or a refused change tells nobody".

| Type                     | Where                                                                                                  | Who is told                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `registration_confirmed` | `registration.service.register` (free), `payment-settlement.service` (paid; webhook and sync)          | the buyer                                                                              |
| `registration_cancelled` | `registration.service.cancelMyRegistration`                                                            | the person who cancelled; says whether a refund is on its way                          |
| `checked_in`             | `registration.service.checkInAttendee` (event check-in only)                                           | the ATTENDEE scanned, not the staff member                                             |
| `payment_failed`         | `payment-webhook.service.handleFailed`                                                                 | the buyer; one per failed Stripe event, with the safe sentence the checkout page shows |
| `refund_processed`       | `payment-refund.service` (`confirm` and `applyChargeRefunded`), only when `markSucceeded` really flips | the buyer; carries `payment_id` and `refund_id` ("View receipt")                       |
| `password_changed`       | `password-reset.service.resetPassword`, through a hook inside the repository's transaction             | the account                                                                            |
| `event_cancelled`        | `event.service.cancelEvent`; the repository's UPDATE returns the user ids it cancelled                 | everyone who held a ticket                                                             |
| `session_updated`        | `session.service.updateSession`, only when the TIME or HALL changed                                    | people who hold a booked seat                                                          |
| `session_cancelled`      | `session.service.cancelSession`; the UPDATE returns the seat holders                                   | people who held a booked seat                                                          |
| `poll_opened`            | `poll.service.openPoll`, through a hook inside the opening's transaction                               | people who hold a seat in the poll's session                                           |

Fan-out uses `notifyMany` (one multi-row INSERT per 500 people) and `dispatch` adds all the in-app
jobs with one `addBulk` per 500. Decisions: a paid **session seat** sends nothing (not in the
matrix); `checked_in` is the event check-in only; **event announcements were built afterwards**
(2026-12-18, see "Event announcements" below). Known limits: the new SQL (`findAfter`, `insertMany`, the three transactions with hooks)
is only unit-tested with fakes, not against a real database; push and email for these types come
in their own phases.

**UI added after the producers (2026-12-17):**

- **The page of one ticket**, `/my-tickets/[eventId]` (`MyTicketView`): the QR code and the code
  straight away, the event, the status, the booked sessions, and the right message for a pending,
  ended or cancelled ticket. Backed by `GET /api/me/registrations/[eventId]` (the list's row shape,
  404 for an event the person never registered for), `getMyTicket` in the service, and
  `useGetMyTicket`. The QR, code and copy button are one shared `TicketPass`, used by this page and
  by the "Your ticket" dialog. Its query key is separate from the list's (the device keeps the list
  pages by a rule that expects their shape), and `invalidateMyTickets` refreshes both.
- **Links that open it directly:** the `registration_confirmed`, `registration_cancelled` and
  `checked_in` notifications ("View ticket") and the paid "You are registered" screen
  ("View ticket"). Without the event (deleted) a notification falls back to the list.
- **Money notifications open the payment history** (one link per notification, worked out from the
  linked ids, never stored): a PAID `registration_confirmed` (it has a `paymentId`) → "View
  receipt" (`/payment-history/<paymentId>`, a receipt has the payment's id); `refund_processed` →
  its receipt (`/payment-history/<refundId>`); `payment_failed` → the history list (a failed
  payment has no receipt). A free registration has no payment, so it still opens the ticket.
  **Decided on the server:** `notificationAction` (one `switch` on the type, in
  `utils/notification-action.ts`) is called by `toNotificationDto`; the list API and the SSE stream
  send the same DTO, and the client only renders `action.href` and `action.label` (it never sees
  the linked ids). Only in-app paths are possible (`href` must start with `/`).
- **The popup** for a notification that arrives live (`NotificationToasts`, drawn into `<body>`,
  bottom-right and the bottom of a phone): icon, title, start of the message, the notification's
  link, a close button; at most 3 at once; closes after 8 s but not while the mouse or the keyboard
  is on it; a polite live region. The bell owns it: the stream hook calls `onNotification` for each
  live message.

#### Event announcements (built 2026-12-18, Build mode; left: your manual check)

An organizer writes a short message and everyone holding a ticket is told, in-app and by push.

- **Feature** `src/features/announcements` (it imports `events/server` for the ownership rule and
  `notifications/server` for delivery; neither imports it back). No migration: the `announcement`
  type and `is_urgent` already existed.
- **API** `POST /api/events/[eventId]/announcements`, body `{ title (1-100), message (0-300),
isUrgent }`, answers `{ recipients }`. Permission `NOTIFICATION_SEND_EVENT` (organizer only; an
  admin gets 403). The audience is never in the request: it is every `registered` ticket holder,
  one row per person.
- **Rules** (`announcement.service.send`): the organizer must OWN the event (`getEventIfOrgOwns`,
  a write: someone else's event is 404); the event must be published (409 `EVENT_NOT_PUBLISHED`)
  and not over (409 `EVENT_ENDED`); one announcement per event every 15 s (Redis `SET NX`, 429,
  stops a double click); at most 20 per event per organizer per day (429). The rows are written in
  ONE transaction (all attendees or nobody) and queued with `dispatch` after the commit. Nobody
  registered: nothing is saved and it answers 0.
- **Screen** the event's new **Announcements** tab (`/organizer/events/[eventId]/announcements`):
  title, message, an urgent checkbox, then a confirmation that says how many people will be told.
  A draft, finished or cancelled event shows why it cannot be announced to instead of the form.
- **Urgent** is saved on each notification, shows an "Urgent" badge, and ALSO sends an email (the
  only email built so far, see Phase 7).
- **Check by hand**: publish an event, register a second account (turn push on for it), send an
  announcement from the organizer's tab, and watch the bell, the popup and the push arrive; press
  send twice quickly and see the 15 s wait; try the same event as another organizer (404).

### Phase 7: Email channel, last (reuse the existing queue)

**Built 2026-12-18 for URGENT ANNOUNCEMENTS ONLY (Build mode; left: apply the migration and your
manual check).** Decision: the other four types of the matrix (`password_changed`,
`registration_confirmed`, `refund_processed`, `event_cancelled`) send no email for now; they are
built when the profile update work is built. To switch one on, add `"email"` back to its row in
`notification-registry.ts` (and its test); nothing else changes.

- **Migration** `drizzle/0026_*.sql`: `notifications.email_sent_at` (nullable). Run
  `pnpm db:migrate`. No sweeper index (there is no sweeper yet).
- **Job** `notification-email` in the EXISTING `email` queue, data `{ notificationId }` only
  (`.strict()` schema, so an address or a title is refused). Job id `notification-email-<id>`.
  `dispatch` queues it for every notification whose channels include `email`
  (`enqueueNotificationEmails`, `addBulk` per 500, after the commit, never throws).
- **Worker**: the same email worker. Its new case hands the id to a handler that
  `scripts/email-worker.ts` passes in (`startEmailWorker({ notificationEmail })`), so the email
  feature never imports notifications (notifications already imports email to queue). The handler
  is `notification-email.processor.ts`: it reads the row, the address and the first name from
  Postgres, skips a deleted notification, an already stamped one, or a type the matrix gives no
  email, renders `email/templates/notification.template.ts` (escaped, one-line subject, absolute
  link), sends with Resend key `notification-email/<id>`, then stamps `email_sent_at`.
- **Exactly once**: two layers, the stamp and the Resend idempotency key (a run that sent but could
  not stamp is retried safely).
- **Failures** go to the EXISTING `email-dead-letter` queue and the Email failures screen (type
  "Notification", recipient shown as "unknown" because the job holds no address). The message
  stored there is fixed text, never a raw database error.
- **Where it is sent**: `sendEmail` sends to `EMAIL_TO` from the environment (the Resend sandbox
  setup), not to the attendee's own address. Change that one line when a domain is verified.
- **Check by hand**: apply the migration, restart the worker (`pnpm worker:email`), send an
  announcement marked urgent, and look for the email in the `EMAIL_TO` inbox; send a normal one
  and see none; send the urgent one again and see no duplicate.

The original design (kept for the other four types):

- Add `email_sent_at` (and an index for the sweeper) in a small migration.
- New email job `notification-email` with data `{ notificationId }` only; `EmailJobs` gets a line;
  one generic template rendered from the notification row; idempotency key
  `notification-email/<notificationId>`.
- Enqueue only for the matrix rows with email: `password_changed`, `registration_confirmed`,
  `refund_processed`, `event_cancelled`, and `announcement` when `is_urgent`. The forgot-password
  email stays exactly as built (auth, not a notification).
- Failures go to the EXISTING `email-dead-letter` queue (no new queue, no new worker: the job is a
  new name in the existing email queue, and the existing worker and admin screen handle it).
- Done when: each emailed type sends exactly one email even if the job runs twice, and
  non-email types never send one.

### Phase 8: Hardening and delivery

**Built 2026-12-18 (Build mode). Decisions: the push device cap, the Sentry audit and the docs
(catalog statuses, API collection, architecture diagram) were skipped.**

- **Rate limits**: nothing to add. Every notification route already has `user-read` / `user-write`;
  an announcement also has a 15 s cooldown per event and a daily cap.
- **Retention** (`notification-retention.service`, cron `GET /api/cron/notifications/clean-old`,
  daily 06:00 in `vercel.json`, secret-protected like the other crons): deletes notifications that
  were READ and are older than 90 days, in pieces of 1,000, at most 20 pieces (20,000 rows) per run.
  An unread notification is never deleted. Answers only a count.
- **Sweeper** (`notification-sweeper`, started by `scripts/email-worker.ts`, every 5 min): finds
  notifications 5 min to 2 h old whose `push_sent_at` / `email_sent_at` is still empty (only for
  the types the matrix pushes or emails) and queues their job again. Each notification is swept at
  most ONCE per channel (a Redis flag, 24 h), so a person with no push device costs one job, not
  one per run. A failed queue gives the flags back. Both workers already skip a notification that
  is stamped, and job ids are fixed, so an overlap sends nothing twice. In-app needs no sweep.
- **Load check (run once and removed, 2026-12-18)**: an announcement to 500 people against the
  real database and Redis, with the three queues in parallel like `dispatch`. 500 notification
  rows took about 0.4 s and 1,500 jobs about 1.2 s once the queue connections were open, so the
  organizer's request takes about 1.6 s. BUT the first request after a cold start also pays the
  Redis connection of the three queues: about 11 s was measured (one connection even timed out
  and retried), close to the browser's 15 s limit. Every serverless cold start on Vercel pays it.
  Fix when it matters: queue the jobs after the response is sent (Next's `after()`), so the
  organizer never waits for Redis.
- **End-to-end test (dropped, 2026-12-18)**: a Playwright test was written and then removed
  without ever being run (it needed a running stack and test accounts). Playwright is not set up
  in this repo (TEST-2 in `docs/remaining-work.md` is still open).

## 7. Pitfalls

- Never put title, body, address or push keys in a job, a log line, a dead letter or Sentry.
- Enqueue only after the transaction commits, never inside it.
- BullMQ job ids cannot contain `:`; use `-`. Fixed job ids make double clicks harmless.
- SSE: heartbeat or proxies close idle streams; always clean up the Redis subscriber on abort.
- Ownership on every read and write; another person's id answers 404.
- Push permission prompt only from a user click. `410 Gone` means disable, not retry.
- The list uses page numbers; a notification arriving while someone is on page 2 can shift one row
  between pages (accepted; a cursor would avoid it).
- Fan-out in batches; one huge transaction blocks the table.
- A pg enum needs a migration for every new type; do not reorder or remove values.

## 8. Tracker

| Phase                            | Status                                                                                   | Date       |
| -------------------------------- | ---------------------------------------------------------------------------------------- | ---------- |
| 0 Design (matrix + schema)       | Done                                                                                     | 2026-12-17 |
| 1 Schema and migration           | Done: schema, migration 0025 applied, schema test passing (only the commit is left)      | 2026-12-17 |
| 2 In-app: inbox + first producer | Built and tested, free AND paid ticket; left: your manual check                          | 2026-12-17 |
| 3 In-app: queue, worker, SSE     | Built and tested (in-app dead letter queue included); left: your manual check            | 2026-12-17 |
| 4 Push channel                   | Done: built, tested, and checked by hand (in-app and push both arrived on a deployment)  | 2026-12-18 |
| 5 Dead letter admin (retry)      | Built and tested (permission, API, screen, retry/discard); left: seed + your check       | 2026-12-18 |
| 6 Producers                      | All 11 types built (announcements 2026-12-18); left: your manual check                   | 2026-12-18 |
| 6b UI after the producers        | Done: ticket page, popup, money notifications open the payment history; left: check      | 2026-12-18 |
| 7 Email channel (last)           | Urgent announcements only, built; the other 4 types wait for the profile update work     | 2026-12-18 |
| 8 Hardening                      | Retention, sweeper built; load checked once; e2e, device cap, Sentry audit, docs skipped | 2026-12-18 |

### Still open (as of 2026-12-18)

- **Your manual check** of Phases 2, 3 and 6: free and paid registration, cancel, check-in, failed
  payment, refund, event/session/poll changes, the bell, the popup, and both ticket links. The new
  SQL (`findAfter`, `insertMany`, the transactions with hooks) is only tested with fakes so far.
- **Announcements** (`announcement`, ORG-3, NOTIF-6): event announcements are built (below). Not
  built: platform-wide announcements by an admin (`NOTIFICATION_SEND_ALL`, no requirement asks for
  it) and a history of sent announcements (it would need a table of its own).
- **Parked hardening:** a failing `notify()` inside a producer's transaction rolls the whole thing
  back (for a paid ticket, the confirmation). A savepoint around `notify()` would stop that.
- **Offline ticket:** the single-ticket query is not kept on the device yet (the QR would need a
  rule for it).
- **Catalog:** NOTIF-2 to NOTIF-5 and NOTIF-7 stay `Todo` in `docs/requirements-catalog.md` until
  you have verified them.
- **Email (Phase 7)** is built only for urgent announcements (2026-12-18). Decision: no email for
  registration, cancellation, refund, password change or event cancelled yet; they are built when
  the profile update work is built.
- **Apply the migration** `drizzle/0026_*.sql` (`pnpm db:migrate`) before the worker sends email.
- **Built already:** push (4), dead letter admin and retry (5), announcements, email for urgent
  announcements, hardening (8). Parked: the savepoint around `notify()`, `NOTIF-1` reminders.
