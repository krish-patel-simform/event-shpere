# Notifications: design and phase plan

Covers NOTIF-1 to NOTIF-7 and ORG-3 (see `docs/requirements-catalog.md`). Build **one channel at a
time, email last**; each phase ends in something that works and is tested. Update the tracker
(bottom) after every phase.

## 1. What exists today

| Piece                                                           | State                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `/notifications` page, list, filters, preferences card          | Built on **sample data** (`src/features/notifications`), no API                |
| Email queue + worker (BullMQ, Redis), `scripts/email-worker.ts` | Built (auth emails: account setup, CMS access, organizer rejected, reset, OTP) |
| Email dead letter queue (Redis) + admin screen                  | Built, but job data sits in Redis in plaintext (one-time links)                |
| Serwist PWA                                                     | Built, no `push` handler yet                                                   |
| Notification tables, SSE route, push, producers                 | **None**                                                                       |

## 2. The situation matrix (the product rules)

The channels for each situation are **fixed by this table**, not chosen by the user. That is why
there are no per-user preference tables in this plan (the existing "Delivery preferences" card
stays marked Static until we decide to add them).

| Situation (`type`)                   | In-app | Push |        Email        | Reason                                                |
| ------------------------------------ | :----: | :--: | :-----------------: | ----------------------------------------------------- |
| Forgot password → reset link         |   –    |  –   |       ✅ only       | Not logged in. **Not a notification row**: auth email |
| `password_changed`                   |   ✅   |  –   |         ✅          | Security: must know even if they never open the app   |
| `registration_confirmed` (free/paid) |   ✅   |  ✅  |         ✅          | Must survive in the inbox for check-in day            |
| `payment_failed`                     |   ✅   |  ✅  |          –          | Mid-checkout, they are looking at the screen          |
| `refund_processed`                   |   ✅   |  –   |         ✅          | Financial record, not urgent now                      |
| `registration_cancelled`             |   ✅   |  ✅  |          –          | Know right away, not a record to dig up               |
| `checked_in`                         |   ✅   |  ✅  |          –          | Confirms the scan worked, matters only right then     |
| `event_cancelled`                    |   ✅   |  ✅  |         ✅          | Rare, high impact, must reach them even offline       |
| `session_updated` (time/hall)        |   ✅   |  ✅  |          –          | Frequent: email would spam                            |
| `session_cancelled`                  |   ✅   |  ✅  |          –          | Same                                                  |
| `announcement`                       |   ✅   |  ✅  | only if `is_urgent` | Organizer flags urgent to also email everyone         |
| `poll_opened`                        |   ✅   |  ✅  |          –          | Only matters for a few minutes                        |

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
   email = `email_sent_at` (added in the email phase). A delivery that fails for good is tracked
   in the DLQ table, not in a delivery-status table. **There is ONE dead letter queue for all
   channels** (one table + one queue, `notification-dead-letter`); each entry stores its
   `channel`, so an admin filters by channel instead of looking in three places.
7. **Idempotent producers without a dedupe column**: `notify()` is called only when the state change
   really happened (inside the same transaction as the registration / payment / refund update).
   A redelivered Stripe webhook is already stopped by `stripe_webhook_events`, and a double click
   by the registration's own unique constraint, so neither reaches `notify()` twice.
8. **Enqueue after commit; a sweeper covers a missed enqueue.** Rows where `push_sent_at IS NULL`,
   the type includes push and `created_at` is older than a minute get re-enqueued (a fixed job id
   makes a double enqueue harmless).
9. **SSE** (Redis pub/sub for the live signal; the event id is the notification's `created_at` +
   `id`, so a reconnect with `Last-Event-ID` replays what was missed from Postgres).
10. **Push** is Web Push with VAPID (`web-push`, **not installed yet**: read its docs first).
11. `type` is a **pg enum** (as you specified); adding a type later = a migration (`ALTER TYPE …
ADD VALUE`). `category` is not stored: derived from the type in code.

## 4. Schema

Exactly your schema (`src/db/schemas/notifications.schema.ts`, migration
`drizzle/0025_green_lockjaw.sql`, applied 2026-12-17). The only later addition is the dead letter table in Phase 5 (marked **+**).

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

### **+** `notification_dead_letters` (added in Phase 5: the ONE DLQ for every channel, no content)

`id`, `notification_id` (FK, restrict), `channel` (`in_app` | `push` | `email`: which channel failed),
`notification_type`,
`error_code` (short code from a closed list), `attempts`, `status` (`open` | `retried` |
`discarded`), `failed_at`, `resolved_by` (FK users, set null), `resolved_at`, `retry_count`.
It holds **no title, body, address or endpoint**: an admin sees "push for notification 3f2a…
failed 5 times: PUSH_GONE". Retry reads the `channel` and re-queues the same notification id into
that channel's queue; the worker re-reads the content from Postgres. Index `(status, channel,
failed_at desc)`; one OPEN row per (`notification_id`, `channel`) (partial unique index).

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
failed after N attempts ─► notification_dead_letters row (channel stored) + the single notification-dead-letter queue (id + channel only)
```

Layering: route → service → repository → db; Zod on every request and response; DTOs, never rows;
a person reads and marks only their own rows (another person's id answers 404).

## 6. Phases

One phase at a time. Mentor workflow per phase: explain, you choose Learn or Build, review.

### Phase 0: Design (this document)

### Phase 1: Schema and migration

- `notifications.schema.ts` holds the tables of section 4 (enum `notification_type`,
  `notifications`, `push_subscriptions`, relations, two indexes); the DLQ table waits for Phase 5.
  **Done 2026-12-17, typecheck green.**
- Migration `0025_green_lockjaw.sql` generated and applied (creates the enum, both tables, 8 FKs,
  3 indexes). **Done 2026-12-17.** Still to commit together with the schema.
- Schema test `src/db/schemas/__tests__/notifications.schema.test.ts`, 13 tests passing
  (**done 2026-12-17**) (like `calendar.schema.test.ts`): table and column names, the enum values, the
  `is_urgent` default, `ON DELETE` rules of the FKs.
- Done when: migration committed with the schema, tests green, `pnpm db:studio` shows the tables.

### Phase 2: In-app channel, part 1: the inbox (no queue)

- `notification-registry.ts` (type → category, icon/tone, channels; replaces the 14 sample types
  and `NOTIFICATION_TYPE_META`), `notification.repository.ts`, `notification.service.ts`
  (`notify()`), DTO + Zod.
- Routes: `GET /api/me/notifications` (keyset pagination, filter all/unread/category),
  `GET /api/me/notifications/unread-count`, `PATCH /api/me/notifications/:id/read`,
  `POST /api/me/notifications/read-all`.
- UI: React Query hooks (one per file), list from the API (skeleton / empty / error), unread badge
  in the shell, mark read, derived "Open" link per type. Preferences card stays Static.
- First producer to prove the loop: `registration_confirmed` (NOTIF-2).
- Done when: registering for an event shows a notification and badge on the next page load;
  another user cannot read or mark it; double submit creates one row.

### Phase 3: In-app channel, part 2: queue, worker and live SSE (NOTIF-5)

- Queue `notification-in-app` + `scripts/notification-worker.ts` (`pnpm worker:notifications`,
  starts every channel worker in one process) + the sweeper.
- Worker publishes `{ notificationId }` to Redis `notif:user:<id>`.
- `GET /api/me/notifications/stream`: auth, heartbeat comment ~25 s, `Last-Event-ID` replay
  (rows created after the last id seen), Redis subscriber cleaned on abort. Read the streaming section of the Next.js docs in
  `node_modules/next/dist/docs/` first.
- Client `EventSource` hook with auto-reconnect, updates the list and badge.
- Done when: an action in one tab shows live in another; restarting the server loses nothing.

### Phase 4: Push channel (NOTIF-5 on closed tabs)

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

- Add `notification_dead_letters`; worker `failed` handler (no attempts left) inserts the row and
  adds `{ notificationId, channel }` to the single `notification-dead-letter` queue (no worker
  processes it; same pattern as the email DLQ). In-app, push and (Phase 7) email workers all use the
  same `moveToDeadLetter(channel, notificationId, errorCode, attempts)` function.
- Error-code mapper: provider error → closed list (`PUSH_GONE`, `PUSH_RATE_LIMITED`,
  `PUSH_PROVIDER_5XX`, `TIMEOUT`, `REDIS_PUBLISH_FAILED`, …). Raw messages are never stored.
- Admin API (permission-gated, reuse the pattern of the email-failures screen):
  `GET /api/admin/notification-dead-letters?channel=&status=`, `POST …/:id/retry`, `POST …/:id/discard`; retry uses a
  fixed job id so a double click queues once.
- Admin UI: id, type, channel, code, attempts, time; **never** content. Retention cleanup.
- Decision here: also move the existing email DLQ to the id-only model, or leave it.
- Done when: a forced failure ends in the DLQ with ids only, an admin retry delivers it, and a
  search of Redis finds no title, body, address or endpoint.

### Phase 6: Producers (one situation at a time)

`registration_confirmed` is done in Phase 2. Then, each with tests (including "called twice creates one row"):
`payment_failed` and `refund_processed` (Stripe webhook handlers, `payment_id`/`refund_id`),
`registration_cancelled`, `checked_in` (check-in service), `event_cancelled` and `session_updated`
/ `session_cancelled` (the places that today only leave a "tell the attendees" note),
`poll_opened` (when a poll opens, to people booked in that session), `password_changed` (auth),
`announcement` (ORG-3, NOTIF-6: compose form, audience = the event's attendees, fan-out in batches
of ~200 rows per transaction, `is_urgent` toggle, permission + ownership check).
In this phase, in-app and push are live for every type; the email column of the matrix is waiting
for Phase 7.

### Phase 7: Email channel, last (reuse the existing queue)

- Add `email_sent_at` (and an index for the sweeper) in a small migration.
- New email job `notification-email` with data `{ notificationId }` only; `EmailJobs` gets a line;
  one generic template rendered from the notification row; idempotency key
  `notification-email/<notificationId>`.
- Enqueue only for the matrix rows with email: `password_changed`, `registration_confirmed`,
  `refund_processed`, `event_cancelled`, and `announcement` when `is_urgent`. The forgot-password
  email stays exactly as built (auth, not a notification).
- Failures go to the same single notification DLQ with `channel = email` (the existing auth-email
  DLQ stays as it is unless the Phase 5 decision says otherwise).
- Done when: each emailed type sends exactly one email even if the job runs twice, and
  non-email types never send one.

### Phase 8: Hardening and delivery

Rate limits (subscribe, read-all, announcement send), retention (delete old read notifications),
Sentry with ids only, E2E (register → live notification → mark read), a 500-attendee announcement
load check, docs: requirements catalog statuses, `docs/remaining-work.md` (point to this file), API
collection, architecture diagram.

## 7. Pitfalls

- Never put title, body, address or push keys in a job, a log line, a dead letter or Sentry.
- Enqueue only after the transaction commits, never inside it.
- BullMQ job ids cannot contain `:`; use `-`. Fixed job ids make double clicks harmless.
- SSE: heartbeat or proxies close idle streams; always clean up the Redis subscriber on abort.
- Ownership on every read and write; another person's id answers 404.
- Push permission prompt only from a user click. `410 Gone` means disable, not retry.
- Keyset pagination for the list (offset breaks when new rows arrive at the top).
- Fan-out in batches; one huge transaction blocks the table.
- A pg enum needs a migration for every new type; do not reorder or remove values.

## 8. Tracker

| Phase                            | Status                                                                              | Date       |
| -------------------------------- | ----------------------------------------------------------------------------------- | ---------- |
| 0 Design (matrix + schema)       | Done                                                                                | 2026-12-17 |
| 1 Schema and migration           | Done: schema, migration 0025 applied, schema test passing (only the commit is left) | 2026-12-17 |
| 2 In-app: inbox + first producer | Todo                                                                                |            |
| 3 In-app: queue, worker, SSE     | Todo                                                                                |            |
| 4 Push channel                   | Todo                                                                                |            |
| 5 Dead letter queues             | Todo                                                                                |            |
| 6 Producers                      | Todo                                                                                |            |
| 7 Email channel (last)           | Todo                                                                                |            |
| 8 Hardening + docs               | Todo                                                                                |            |
