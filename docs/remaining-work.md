# EventSphere – everything that is still pending

One list of all open work, checked against the code and the spec on 2026-11-12. Tick an item when
its API, UI and tests are done, then update its status in
[requirements-catalog.md](requirements-catalog.md). It replaces the open items of
`auth-remaining.md`, which can be removed once you agree.

IDs like `DISC-3` are from the catalog. "Static" means the screen exists but shows sample data.

## 1. What is finished (verified in the code, tests passing)

| Area               | What works today                                                                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth and admin     | sign up (user, organizer), verify email, login, logout, refresh, forgot and reset password, set password from an invite, admin users and organizers pages (approve, reject, reopen, suspend, reactivate, resend invite, send reset link), create organizer. |
| Speakers           | public list and profile (Postgres + Strapi), admin or organizer adds a speaker and resends the invite, the speaker edits their own profile.                                                                                                                 |
| Public listing     | `/events`: search by title, Date (upcoming / past), Price (free / paid), sort (soonest, latest, price, popular), server paging. Card: banner, title, date, venue, price, seats left.                                                                        |
| Public event page  | banner, tagline, about, schedule by day, speakers, venue with map, FAQ, cancelled banner, "coming soon" when Strapi is down. Each session opens `/events/[slug]/sessions/[sessionId]`.                                                                      |
| Organizer events   | create (stepper), edit, page content in Strapi, cover and gallery, publish, cancel, delete a draft (also removes the Strapi page, session entries and files), My events with tabs, counts, search, sort, paging.                                            |
| Organizer sessions | list, add, edit, cancel, speakers, content and cover, halls, hall availability, schedule board with drag and drop and clash rules.                                                                                                                          |
| Venues and halls   | admin list, create, detail, edit venue and hall, add or delete a hall, delete a never-used venue, activate or deactivate venue or halls (blocked while a session that is not over uses them), public venue browse.                                          |

## 2. Suggested order (and why)

1. **Finish week 1 auth** (section 4): profile, avatar, change password, route protection, rate
   limits. Small tasks that close a module, and `/profile` is already built on sample data.
2. **Free registration** (REG-1, 2, 3, 4): the next click after the event page. Register, cancel,
   see status, with the seat check inside one database transaction. Unlocks agenda, attendees,
   real seats left, popular sort and the dashboards.
3. **Paid registration with Stripe** (REG-5, 6, 7): Checkout in test mode, a verified webhook marks
   the ticket paid, confirmation page, transaction history. Builds on step 2.
4. **Close the discovery gaps** (section 3A): category, event type, date range, city, sold-out
   filter. They are spec items (DISC-1, DISC-3) that are only partly met.
5. **Personal agenda and bookmarks** (AGD-1, 2, 3, 5) and keyboard drag and drop (AGD-4).
6. **Polls** (ORG-4, POLL-1 to 5), then **notifications, announcements and SSE** (NOTIF-1 to 7,
   ORG-3). They need registered attendees and produce the notifications.
7. **Analytics dashboards** on real data (DASH-1 to 8, BE-6), replacing the sample files.
8. **Quality and delivery**: Sentry, error pages, PWA, tests, CI and SonarCloud, Vercel deploy,
   API collection, test report, documentation.

## 3. Events, listing, event details, sessions, schedule board, venues

### 3A. Discovery and listing (DISC-1, DISC-3)

- [ ] **Event category**: `events` has no category column, so the card cannot show one and the
      list cannot filter by it. Decide (Postgres enum, or a small table), then: column and
      migration, create and update schemas, form field, public DTO and card badge, `category`
      filter, filter group in `PublicEventFilters`.
- [ ] **Event type**: the catalog says `in_person | online | hybrid` on `events`, but the column
      does not exist (only sessions have a `mode`). Add it, with the publish rule "in person and
      hybrid need a venue" in the service, the form field and a list filter.
- [ ] **Date filter**: only Upcoming / Past today. Add a date range or quick choices (this week,
      this month).
- [ ] **City filter**: shown disabled (Static). Add `city` and `state` to the list query and
      repository (venues have both), then enable it.
- [ ] **"Hide sold-out events"**: shown disabled. Filter on seats left above zero, or no limit.
- [ ] **Popular sort** works but counts registrations, so every event is 0 until REG-1 exists.

### 3B. Event and session pages (DET-1, DET-2)

- [ ] **"Organised by"** on the public event page is a fixed "Organiser" (Static). Add the
      organisation name to the public detail DTO and show it.
- [ ] **Public session page: "Book this session"** (DET-3) shows the real price and seats left,
      but the button is a disabled "Booking opens soon" placeholder until session booking (REG)
      exists. Then it should book, and say "Booked" / "Log in to book". Also check by hand: the
      cover hero (with and without an image), the speakers' photo, job title and company (they
      come from `GET /api/speakers?ids=`), and the venue and seats in Details. The new SQL
      (venue join and booked-seats count in `findPublicSession`) was never run against Postgres.
- [ ] **Session description on the schedule** (DET-2): rows show name, speakers, start and end;
      the description is only on the session's own page. Decide: accept that, or add a one-line
      summary to the public session list item.
- [ ] **Register button** is disabled until registration exists.
- [ ] **Check by hand: speaker page "Sessions"** (SPK-2; built and unit tested, the SQL was only
      rendered, never run against Postgres). `GET /api/speakers/[slug]/sessions?timeline=now|upcoming|past`
      (grouped by event, paged by event). Check: a speaker with a live, an upcoming and a past session
      shows each in its own section; a draft or cancelled session, and a draft or cancelled event,
      never show; seats left drops after a booking; a suspended speaker is a 404.
- [ ] **Speaker page: still missing from the design**: ratings (★ per session and event, average
      rating; there is no ratings table), event thumbnails (they live in Strapi), the "Log in to
      book" banner for guests, the "At a glance" card (dropped on purpose), and co-speakers on a
      session row (dropped on purpose).
- [ ] **Session page actions**: add to my agenda, bookmark, register (need AGD-1, AGD-5, REG-1).

### 3C. Schedule board (AGD-4)

- [ ] **Keyboard drag and drop**: the board has only Mouse and Touch sensors
      (`ScheduleBoard.tsx`). Add dnd-kit's `KeyboardSensor` with screen-reader announcements, or a
      "Move to…" dialog on each block. Today the keyboard route is the Edit session form, which
      works but is not drag and drop. The spec and the `drag-and-drop` skill ask for keyboard access.

### 3D. Organizer screens still static

- [ ] **Attendees tab** `/organizer/events/[eventId]/attendees`: all sample data, Export CSV off.
      The API is done (`GET /api/events/[eventId]/attendees`: search by name, email or ticket
      code, `status` and `checkedIn` filters, paging, owner check, tab counts in `meta.counts`).
      Still to do: wire the page to it (hook, loading, empty and error states, tests) and
      Export CSV.
- [ ] **Quick actions** on the event overview (send notification, manage polls, view analytics) are
      switched off. They come with NOTIF-6, ORG-3, ORG-4 and DASH.
- [ ] **Speaker "My sessions"** `/speaker/sessions`, its detail page and **submit a session**
      `/speaker/sessions/new` use sample data. The spec has organizers assigning speakers, not
      speakers proposing sessions. Decide: wire "My sessions" to real data
      (`GET /api/me/sessions` through `session_speakers`) and drop the submission call, or build
      it. File upload for materials and the live console are shown as not available.

### 3E. Venues and halls

- [ ] **Check by hand: edit and delete a venue** (`VEN-2`, `VEN-3`; built and unit tested, not yet
      tried against Postgres). As an admin: edit a venue (only the changed fields are sent;
      renaming to an existing venue in the same city shows 409); edit a hall (rename, seats; a
      name used by another hall shows 409); delete a venue that has no event and no session, and
      it disappears from the list; delete a venue that has an event (even a past or draft one) and
      the dialog says to deactivate it instead. A hall with a session that is not over yet
      (draft, future or live) cannot be edited at all (409 `HALL_HAS_SESSIONS`, names the
      sessions); once they are over or cancelled it can. Venue edits are not locked yet.
- [ ] **Hall guard race**: saving a session checks "hall is active" without locking, so a session
      saved at the same instant as a deactivation could still land in an inactive hall. Lock the
      hall row when a session is saved (sessions repository).

## 4. Auth and admin (week 1 leftovers)

- [ ] **AUTH-3** profile: `GET` and `PATCH /api/me/profile` (names in `users`; phone, city, postal
      code in `user_profiles`). `/profile` runs on sample data until this exists.
- [ ] **AUTH-4** avatar: `POST` and `DELETE /api/me/profile/avatar`, stored in `user_profiles`
      (reuse the speaker photo checks; delete the old file).
- [ ] **AUTH-5** change password: `PATCH /api/me/password`. A wrong current password is a 400 on
      the field, not 401. One transaction updates it and ends the user's other sessions.
- [ ] **Profile page** `/profile`: wire the name form, avatar and password form (React Hook Form +
      Zod, loading, error and success states). Time zone, two-step verification, device list and
      delete account stay off.
- [ ] **AUTH-8** route protection in `proxy.ts` (the file does not exist yet): guests to
      `/dashboard`, `/profile`, `/admin/*` go to `/login`; signed-in users on `/login` or
      `/signup` go to `/dashboard`. Only a cookie check; the real check stays in each API route.
- [ ] **BE-7** rate limiting: only resend-invite and the password-reset link have a cooldown.
      Add it to login, resend-otp and the reset submit; vote routes later.
- [ ] **ADM-6 to ADM-9** are marked In progress in the catalog: verify and close them.
- [ ] **Admin dashboard on real data**: `AdminOverview` uses `ADMIN_OVERVIEW_SAMPLE`. Wire the
      approval queue to `useGetOrganizerList({ verification: "pending" })` and add
      `GET /api/admin/stats` (users, new users, approved and pending organizers, suspended,
      weekly sign-ups). Published and draft events and registrations can use the events tables now
      and the registrations table later.
- [ ] **Organizer review screen** `app/(app)/dashboard/page.tsx` still uses `SAMPLE_APPLICATION`:
      load `GET /api/me/organizer-application`. Known gap: an attendee with a pending or rejected
      application sees the attendee home instead of the review screen until this is wired.
- [ ] **Organizers page**: Resend invite and Delete organizer (only while not verified) have APIs
      but no buttons or hooks. The Events and Registrations columns stay hidden until the data
      exists.
- [ ] **Users page**: tab counts (one `count(*) FILTER` query), an Unverified email filter,
      `organizerStatus` per row, "Last active" (needs `users.last_login_at`, set at login), and
      the menu actions Change role and Send password setup link.
- [ ] **User profile page**: event registrations (after REG), audit log (needs an audit table),
      Last active, Change role (`USER_ROLE_MANAGE`, one role per user).
- [ ] **Role home dashboards** (attendee, speaker, organizer) are sample data. They get real data
      as registrations, sessions and analytics arrive.

## 5. Modules not started

### Registration and payments (REG-1 to REG-7)

- [x] **Event registration API (REG-1, 2, 3, 4), no UI yet.** Done and tested: register
      `POST /api/events/[eventId]/registrations` (free or complimentary ticket, seat check and
      unique registration in one transaction, 409 `ALREADY_REGISTERED` on a repeat), my standing
      in one event `GET …/registrations/me`, cancel `DELETE …/registrations/me` (until
      registration closes, also frees the user's session seats), and my tickets
      `GET /api/me/registrations` (paged, `status` and `when` filters). A paid ticket holds the
      seat for 15 minutes and goes on to checkout (see `docs/payment-refund-flow.md`).
- [ ] **Registration UI**: Register / Cancel buttons on the event page, a My tickets page, loading,
      empty and error states, and their tests. Hide the My tickets link from organizers and admins
      (they have no `REGISTRATION_VIEW_OWN`; they use a separate user account to attend).
- [x] **Organizer/admin registration APIs, no UI yet.** Done and tested: the attendee list
      (see the Attendees tab item in 3D) and manual event check-in
      `POST /api/events/[eventId]/check-ins` (body is only the ticket code; organizer for own
      events, admin for any; window from 6 hours before the start until the end; one check-in per
      person per event day in the event's time zone; 409 for a cancelled ticket, a repeat, a
      draft or cancelled event; the window opens `CHECK_IN_OPENS_HOURS_BEFORE` hours before the
      start: 6 in production, a year in `next dev`). Also done: the check-in log
      `GET /api/events/[eventId]/check-ins` (one row per check-in with the person, day, time,
      method and who did it; search by name, email or ticket code, `date` for one event day,
      `sort` newest, oldest or name, paging, `meta.counts` of people checked in out of
      registered), and `sort` (newest, oldest, name) on the attendee list.
- [ ] **Check-ins tab and check-in box (UI).** A new "Check-ins" tab in `EventSectionTabs`
      (`/organizer/events/[eventId]/check-ins`): the "142 of 250 checked in" badge, a box to check
      a person in by ticket code (calls the POST), the log table with search, sort, a day filter
      for multi-day events and paging, and loading, empty and error states. Same page for the
      organizer and the admin. QR scan is BONUS-1.
- [x] **Session attendees API, no UI yet.** Done and tested:
      `GET /api/events/[eventId]/sessions/[sessionId]/attendees`: one row per seat with the
      person, ticket code and `checkedInAt`; the event list's query (`status`, `checkedIn`
      yes/no = pending, `search`, `sort` newest/oldest/name, paging); counts `registered`,
      `cancelled`, `checkedIn` (from the check-in rows, so a session cancelled half-way keeps its
      attendance) and `pending`. A session of another event is a 404. It also has the sort
      `checkedIn` (latest check-in first).
- [x] **Event attendee list: pending by day and the log's details, no UI yet.** Done and tested:
      `GET /api/events/[eventId]/attendees` has an optional `date` (one event day, filters the
      check-in by `event_check_ins.attendance_date`, so "pending on day 2" works and `checkedIn`,
      `checkedInAt`, `checkedInBy` and the counts all mean that day; without it: any day and the
      latest check-in), the sort `checkedIn` (latest check-in first, not checked in last), on each
      row `checkedInBy` (name only) and `checkInMethod`, and `pending` in `meta.counts`. No
      migration.
- [ ] **Remove the event check-in LOG route (`GET /api/events/[eventId]/check-ins`) once the UI
      is wired.** The attendee list now covers what the log shows (day, latest-first, who checked
      in), so after the Check-ins tab uses the attendee list, delete the `GET` (keep the `POST`
      in the same file) and the log's repository method, DTO, schemas and tests.
- [x] **Session booking API, no UI yet.** Done and tested:
      `POST /api/events/[eventId]/sessions/[sessionId]/registrations` (no body, 201 with the
      booking). Needs a live event registration (409 `EVENT_REGISTRATION_REQUIRED`), booking stops
      when the session starts (409 `SESSION_STARTED`) or when registration for the event closes (409
      `REGISTRATION_CLOSED`, the same moment cancelling stops), a repeat is 409 `ALREADY_BOOKED`, a speaker
      of that session is refused (409 `SPEAKER_CANNOT_BOOK`), a paid session holds the seat (201
      `pending_payment` with its `payment`, paid on the checkout page; a speaker of the event books
      it free), a full hall (booked or held seats) is 409 `SESSION_FULL`. The limit is the hall's
      capacity; an online session has no hall and no limit; an in-person or hybrid session with no
      hall yet cannot be booked. A cancelled booking is revived by booking again.
- [x] **Session cancel API, no UI yet.** Done and tested:
      `DELETE /api/events/[eventId]/sessions/[sessionId]/registrations/me` answers the booking as
      `cancelled`. Allowed until registration for the event closes (`registrationClosesAt`, or the
      event start): 409 `CANCELLATION_CLOSED` after. A seat used for the session check-in is 409
      `ALREADY_CHECKED_IN`; cancelling twice answers the cancelled booking; no booking or a
      session of another event is a 404. "Do I hold a seat?" is `bookedSessionIds` of
      `GET /api/events/[eventId]/registrations/me` (no per-session GET on purpose).
- [x] **Cancelling a SESSION or an EVENT (organizer) already cancels the seats and registrations**
      in the same transaction (`session.repository.cancelSession`, `event.repository.cancelEvent`).
      Both are final (no reopen). Still open for them: tell the attendees (notifications) and
      refund paid tickets and paid sessions once Stripe exists (see the Stripe item).
- [x] **Session check-in API, no UI yet.** Done and tested:
      `POST /api/events/[eventId]/sessions/[sessionId]/check-ins` (body is only the ticket code,
      which says who is at the door; organizer for own events, admin for any). Needs a registered
      seat in that session (409 `SESSION_NOT_BOOKED`; a walk-in is not recorded) and the person's
      event check-in of today (409 `EVENT_CHECK_IN_REQUIRED`). One per seat (409
      `ALREADY_CHECKED_IN`). Window: from `SESSION_CHECK_IN_OPENS_HOURS_BEFORE` before the session
      starts (2 in production, a year in `next dev`) until it ends (409 `CHECK_IN_NOT_OPEN` /
      `CHECK_IN_CLOSED`); a cancelled session is 409 `SESSION_CANCELLED`.
- [ ] **Session attendance: log, counts and UI.** A session check-in log and "checked in / booked"
      count (like the event one), a check-in box on the session screen. Attendance must count
      from `session_check_ins`, not from the booking status, so a session cancelled mid-way keeps
      its numbers. Also: cancelling an EVENT should leave sessions that already ended alone.
- [ ] **Registration window after publish.** Publishing now asks for when registration opens and
      closes (both required, from today to before the event starts; `POST /api/events/[id]/publish`
      and the Publish dialog). Still missing: change the window on a published event (`PATCH`
      does not accept it yet, so a mistake cannot be fixed) and show the window on the
      organizer's overview Details card. Events published before this have empty dates (open when
      published, close at the start).
- [ ] **Paid registration (REG-2, 3, 5, 6; `payment-refund-flow.md` phases 3, 4, 6): built and
      unit-tested, NOT yet run on real Stripe.** Done: the 15-minute seat hold, the checkout page
      (PaymentIntent + Payment Element, saved card or new card, 3-D Secure), the verified webhook,
      the "ask Stripe" sync, the daily sweep that also settles a payment whose webhook was lost,
      refunds of duplicate and stray payments, "Payment pending" and "Complete payment" on the event
      card and My tickets, held seats shown on the public pages. **Start with the run-through in
      "Start here" of `docs/payment-refund-flow.md`** (`pnpm dev` + `pnpm stripe:listen`), which also
      recovers two payments that succeeded on Stripe but are still pending here. **Phase 5 (paid
      session seats, 2026-11-27) is built and unit-tested too, with the SAME platform fee as a
      ticket (migration `0016`, applied).** Event speakers book other sessions of their event
      free. **A speaker's ticket takes no seat** (`event_registrations.ticket_kind =
'complimentary'`, migration `0017`, applied). **Phase 7, cancel and refund, is built and
      unit-tested (2026-11-27), migration `0018` applied; first real Stripe check done
      2026-11-30:** a user cancelled a paid session seat and the job
      `GET /api/cron/payments/process-refunds` confirmed the refund (the local `stripe listen` had
      closed, so the webhook did not arrive: the payment stays `succeeded` until the webhook or the
      job confirms, then becomes `partially_refunded`). A user's cancel of a paid ticket or seat
      returns the price (the fee stays); an organizer's cancel of an event or session returns
      everything, and is allowed only before the start and while registration is open
      (`EVENT_STARTED`, `SESSION_STARTED`, `CANCELLATION_CLOSED`). **Still to try by hand:** the
      `charge.refunded` webhook path (with `pnpm stripe:listen` running), an organizer's cancel
      with the full refund (price and fee), and a refused refund (`refund.failed`). Still to do: - Phase 8 (REG-7): the buyer's Payment history and receipts are built (feature `payment-history`, see `docs/payment-refund-flow.md` Phase 8; try it in a browser and against the database: the merged SQL was never run), the organizer's Earnings (`/organizer/earnings`, feature `earnings`) and the admin's Platform revenue (`/admin/revenue`, feature `platform-revenue`) are built as UI ON SAMPLE DATA with a Static preview picker for every state (no API: the Stripe Balance, balance transactions and payouts are to be learned first, see "Part F" of `docs/stripe-integration-topics.md`), the earnings and revenue APIs are partly built (progress table and checklist in `docs/earnings-revenue-api-guide.md`; the admin Overview fees, cost and net and the Transactions tab now come from the Stripe platform ledger with Stripe's own cursor paging, Step 4b done 2026-12-02, no new table; still to try by hand in the browser), the Payouts and Transactions lists of both the admin and the organizer use Stripe's cursors with no tab counts (done 2026-12-02), still to do are the payments inside a payout, CSV exports, the nightly "Matches Stripe" job, a PDF receipt, and the "My payments" breadcrumb link on Saved cards. - Phase 10: a Playwright test of the payment (TEST-2; the card form is Stripe's iframe), and the
      Vercel setup (the Dashboard webhook destination with its own `whsec_`, `CRON_SECRET`, daily cron). - Open decisions (see "Start here"): fees on late and duplicate refunds, a user who became a
      speaker after paying, and the platform fee that loses money per ticket at ₹50.
- [ ] **Payout accounts (PAY-1): built, a few things left.** Done and tested: onboarding,
      sync on return, the thin-event webhook (tried locally with `stripe listen`), the organizer
      page `/organizer/payout` (connect, continue, fix, refresh, dashboard in a new tab,
      disconnect, connect again, replace), the admin page `/admin/payout-accounts` (real API,
      five tabs), the public `GET /api/platform-fee` for the "How you get paid" card. Still to do: - Run migration `0015_payout_account_history` everywhere (adds `closed_at`, allows many
      rows per organizer with one open). - Try **Replace** once in test mode: Stripe needs `applied_configurations` to close a v2
      account (fixed in the gateway, not yet seen working). - Refuse disconnect and replace with 409 while payments are waiting (TODO in the service);
      needs the checkout service. - Disconnect only pauses in our database. Mirroring it to Stripe (deactivate the recipient
      configuration) is optional and untested. - Register the thin-event destination on the deployed Vercel URL and set
      `STRIPE_CONNECT_WEBHOOK_SECRET` there. - The paid-events card on the design was left out on purpose (no API, counts removed). - Sentry is not set up (MON-*): Stripe failures go to the console with `describeError`.
- [ ] **Stripe Customer and saved cards (PAY-2): built, tried only in tests.** Done and tested: the
      Customer made on first need (race-safe), `GET/POST/DELETE /api/me/payment-methods`,
      `…/setup` and `…/setup/complete` (same-card check by fingerprint), the page `/saved-cards`
      (Payment Element in our style, remove, limit of 5, no default card), the 3-D Secure pop-up and
      full-page return, the sidebar link for `PAYMENT_CHECKOUT`. Still to do:
  - Try it by hand in test mode: `4242…`, the 3-D Secure card `4000 0027 6000 3184`, the same card
    twice, remove, and a user with no Customer (empty list).
  - Check in the Stripe dashboard logs that the SetupIntent is card-only (no Bank tab in the form);
    the `allowed_payment_method_types` name comes from the SDK types and was never seen working.
  - Webhook `setup_intent.succeeded` to remove a duplicate when the browser never made the
    follow-up call (with the payment webhook).
  - Speaker is free for their own event and its sessions: done in Phase 5 (a speaker of any session
    of the event books its other paid sessions with no payment).
  - The "My payments" breadcrumb is a label until REG-7 exists; the cardholder name is not shown.
- [ ] **Platform fee page `/admin/platform-fee` (REG-8): try it by hand against Neon** (set a
      fee, schedule one, cancel it, schedule at the same time twice for the 409). The repository
      SQL has never run against Postgres. "Fees collected this month" on it is a Static figure
      until the payments report exists.

### Personal agenda (AGD-1, 2, 3, 5)

- [ ] Agenda and bookmark tables, API, add, remove, reorder with positions saved in one
      transaction, `/my-schedule` on real data and a real `.ics` export.

### CMS leftovers (CMS-2, CMS-3)

- [ ] Content types for announcements and blog articles in Strapi (only speakers, event pages and
      session details exist), and the secret-protected revalidate route for the CMS webhook (no
      revalidate route exists).

### Polls (ORG-4, POLL-1 to 5)

- [ ] Poll, option and vote tables (one vote per user enforced by a unique constraint), organizer
      create and open or close, single and multiple choice limits, results, bar, pie and donut
      charts. `/speaker/polls` is on sample data.

### Notifications and announcements (NOTIF-1 to 7, ORG-3)

- [ ] Notifications table, SSE route with reconnect, reminder job (Vercel Cron, secret-protected),
      registration confirmation, session updates (event cancelled, session moved or cancelled),
      poll announcements, organizer announcements, notification center UI and unread badge
      (`/notifications` is on sample data).

### Analytics dashboard (DASH-1 to 8, BE-6)

- [ ] KPI, line, bar, pie and donut charts, date filter, interaction and refresh, built on SQL
      aggregations scoped to the organizer's own events. `echarts` is installed.

### PWA (PWA-1 to 5)

- [ ] Manifest, Serwist service worker, cached assets and schedules, previously viewed events
      offline, offline banner and fallback page. Nothing exists in `public/` yet.

## 6. Quality, monitoring and delivery

- [ ] **Sentry** (MON-1 to 3): not installed. Failures should be reported without personal data.
- [ ] **Error pages and states** (ERR-1 to 4): no `error.tsx`, `global-error.tsx` or
      `not-found.tsx`, and no offline or network detection.
- [ ] **State** (STATE-1): only one Redux slice exists (`auth-flow`). The project fetches with
      React Query and keeps Redux for client state, so decide which of auth, profile, events,
      registrations, notifications, polling and dashboard need a slice, and note it in the docs.
- [ ] **Structured logs and request IDs** (BE-8): not checked yet.
- [ ] **Tests**: Playwright does not exist (TEST-2: sign up, login, register for an event, poll,
      payment, plus the event journey: create, add session, publish, find, open). Repositories are
      only covered through mocks, so add tests against a test Postgres (TEST-3).
- [ ] **CI and SonarCloud** (SETUP-3, QUAL-1): no workflow or Sonar config exists.
- [ ] **Deploy** (DEP-1): Vercel project, environment variables, migrations on Neon.
- [ ] **Email in production**: `EMAIL_TO` sends every email to one inbox because Resend's test
      sender only delivers to the account owner. Verify a domain, set `EMAIL_FROM` on it and make
      `EMAIL_TO` optional before deploying, or no user receives an email.
- [ ] **Deliverables** (DEL-1, DOD-1): API collection, test report, technical documentation and
      README, and all review comments resolved.
- [ ] **Bonus** (only after every mandatory item): QR check-in, dark mode, Google Calendar export,
      infinite scroll, sharing, recommendations.

## 7. To verify by hand (needs organizer and admin logins)

- [ ] **Delete a draft end to end**: create a draft with a cover, gallery images, a session and a
      session cover; delete it; Postgres has no event or session rows and Strapi has no page,
      session entries or files.
- [ ] **Hall guard**: an upcoming scheduled session in a hall blocks deactivating the hall and its
      venue (409 naming the hall); cancel it, or use one that has ended, and it works. The SQL
      was checked by rendering it, not against Postgres.

## 8. Housekeeping

- [ ] Review and mark Done in the catalog: AUTH-1, 2, 6, 7, 9 and BE-1 to BE-5 (built, still
      Todo).
- [x] New IDs are in the catalog: `VEN-1` admin manages venues and halls, `VEN-2` edit a venue or
      hall, `VEN-3` delete a never-used venue, `DET-3` public session detail page.
- [ ] Commit the seed work (`scripts/seed.ts`, `src/db/seeds/`, still untracked) in its own
      commit with its requirement ID (BE-3).
