# EventSphere – everything that is still pending

One list of all open work. Checked against the code on 2026-12-03 (branch `feature/payment-history`);
the polls, payout-schedule, personal agenda and next-step parts were updated on 2026-12-07
(branch `feature/pooling`). Payments, auth, agenda and Google Calendar were brought up to date on
2026-12-09 (branch `develop`).
Tick an item when its API, UI and tests are done, then update its status in
[requirements-catalog.md](requirements-catalog.md). It replaces the open items of
`auth-remaining.md`, which can be removed once you agree.

IDs like `DISC-3` are from the catalog. "Static" means the screen exists but shows sample data.
Section 9 is the next step (try the agenda and Google Calendar by hand). Section 10 is parked work.

## 1. What is finished (verified in the code, tests passing)

| Area                      | What works today                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth and admin            | sign up (user, organizer), verify email with resend OTP, login, logout, refresh, forgot and reset password, set password from an invite, admin users and organizers pages (approve, reject, reopen, suspend, reactivate, resend invite, send reset link), create organizer.                                                             |
| Speakers                  | public list and profile (Postgres + Strapi), admin or organizer adds a speaker and resends the invite, the speaker edits their own profile.                                                                                                                                                                                             |
| Public listing            | `/events`: search by title, Date (upcoming / past), Price (free / paid), sort (soonest, latest, price, popular), server paging. Card: banner, title, date, venue, price, seats left.                                                                                                                                                    |
| Public event page         | banner, tagline, about, schedule by day, speakers, venue with map, FAQ, cancelled banner, "coming soon" when Strapi is down, Register card. Each session opens `/events/[slug]/sessions/[sessionId]` with a booking card.                                                                                                               |
| Registration and check-in | free and paid register (paid is not yet run on real Stripe), cancel, My tickets `/my-tickets`, session booking and cancel, event and session check-in doors, attendee lists with counts and Refresh, admin view-only on organizers' events (admin keeps check-in).                                                                      |
| Organizer events          | create (stepper), edit, page content in Strapi, cover and gallery, publish, cancel, delete a draft (also removes the Strapi page, session entries and files), My events with tabs, counts, search, sort, paging.                                                                                                                        |
| Organizer sessions        | list, add, edit, cancel, speakers, content and cover, halls, hall availability, schedule board with drag and drop and clash rules, session page with attendees.                                                                                                                                                                         |
| Venues and halls          | admin list, create, detail, edit venue and hall, add or delete a hall, delete a never-used venue, activate or deactivate venue or halls (blocked while a session that is not over uses them), public venue browse.                                                                                                                      |
| Payments (done)           | PaymentIntent + Payment Element checkout (no hosted Checkout page) with a 15-minute seat hold, verified webhook, the full refund flow (user cancel, organizer cancel, refund webhook), saved cards, payout accounts, payment history and receipts. Earnings and platform revenue are UI, partly on sample data, with partly built APIs. |
| Agenda (done)             | `agenda_items` API, My agenda and Build your agenda wired to it, drag and drop inside a clash group with keyboard and screen-reader support (AGD-4 for the agenda), a real `.ics`.                                                                                                                                                      |
| Google Calendar (BONUS-3) | connect, sync, remove synced events, disconnect; a Google event is deleted when a session leaves the agenda or a seat or ticket is cancelled; public `/privacy` and `/terms`. Real-Google run-through still open (section 5).                                                                                                           |
| Polls (built)             | draft, edit, open, close, delete, vote, remove vote, results (bar, pie, donut), live updates over SSE (Redis change counters), session Polls tab, attendee `/live-polls`, overview pages for organizer, admin and speaker (`GET /api/polls/overview`). Leftovers in section 5.                                                          |
| Payout schedule (PAY-1)   | organizer and admin can read and change their Stripe payout interval from the earnings and revenue screens (new `PLATFORM_PAYOUT_SCHEDULE_MANAGE` permission for admins; re-run `pnpm db:seed` on an existing database).                                                                                                                |

## 2. Suggested order (and why)

1. **Finish week 1 auth** (section 4). **Parked on 2026-12-07:** profile, avatar and password change
   (AUTH-3, 4, 5, section 10) are not planned yet. The rest of section 4 can wait with them.
2. **Free registration** (REG-1, 2, 3, 4): done, API and UI (section 5).
3. **Paid registration with Stripe** (REG-5, 6, 7): built. It waits for the run-through by hand in
   `docs/payment-refund-flow.md` ("Start here"), then its catalog status can move.
4. **Close the discovery gaps** (section 3A): category, event type, date range, city, sold-out
   filter. They are spec items (DISC-1, DISC-3) that are only partly met.
5. **Personal agenda** (AGD-1, 2, 3, 4): built, with Google Calendar export (BONUS-3). AGD-5
   (bookmarks) is dropped. **Next step: try both by hand, see section 9.**
6. **Polls** (ORG-4, POLL-1 to 5): built, leftovers in section 5. Then **notifications,
   announcements and SSE** (NOTIF-1 to 7, ORG-3). They need registered attendees and produce the
   notifications.
7. **Analytics dashboards** on real data (DASH-1 to 8, BE-6), replacing the sample files. Admin and
   organizer, speaker and user (attendee) dashboards are all built (tracker in section 5).
8. **Quality and delivery**: Sentry, error pages, PWA, tests, CI and SonarCloud, Vercel deploy,
   API collection, test report, documentation.

## 3. Events, listing, event details, sessions, schedule board, venues

### 3A. Discovery and listing (DISC-1, DISC-3)

- [ ] **Event category**: `events` has no category column (checked 2026-12-03), so the card cannot
      show one and the list cannot filter by it. Decide (Postgres enum, or a small table), then:
      column and migration, create and update schemas, form field, public DTO and card badge,
      `category` filter, filter group in `PublicEventFilters`.
- [ ] **Event type**: the catalog says `in_person | online | hybrid` on `events`, but the column
      does not exist (only sessions have a `mode`). Add it, with the publish rule "in person and
      hybrid need a venue" in the service, the form field and a list filter.
- [ ] **Date filter**: only Upcoming / Past events today (`PublicEventFilters`). Add a date range or
      quick choices (this week, this month).
- [ ] **City filter**: removed from Browse events (2026-12-22, the disabled placeholder is gone). Add `city` and
      `state` to the list query and repository (venues have both), then add the control to `PublicEventFilters`.
- [ ] **"Hide sold-out events"**: removed from Browse events like City. Filter on seats left above zero, or no limit.
- [ ] **Popular sort** counts registrations. REG-1 exists now, so check by hand that the order
      follows the real counts.

### 3B. Event and session pages (DET-1, DET-2, DET-3)

- [ ] **"Organised by"** on the public event page is a fixed "Organiser" (Static,
      `PublicEventDetail.tsx`). Add the organisation name to the public detail DTO and show it.
- [ ] **Public session booking (DET-3)**: the booking card is built (`SessionBookingCard`, slice 2).
      Check by hand: a guest sees "Log in to book"; a booking moves the seats left and shows as
      booked; a paid session shows the held state. Also check: the cover hero (with and without an
      image), the speakers' photo, job title and company (they come from `GET /api/speakers?ids=`),
      and the venue and seats in Details. The new SQL (venue join and booked-seats count in
      `findPublicSession`) was never run against Postgres.
- [ ] **Session description on the schedule** (DET-2): rows show name, speakers, start and end;
      the description is only on the session's own page. Decide: accept that, or add a one-line
      summary to the public session list item.
- [x] **Register button** on the event page: done (`EventRegistrationCard`, slice 1).
- [ ] **Check by hand: speaker page "Sessions"** (SPK-2; built and unit tested, the SQL was only
      rendered, never run against Postgres). `GET /api/speakers/[slug]/sessions?timeline=now|upcoming|past`
      (grouped by event, paged by event). Check: a speaker with a live, an upcoming and a past session
      shows each in its own section; a draft or cancelled session, and a draft or cancelled event,
      never show; seats left drops after a booking; a suspended speaker is a 404.
- [ ] **Speaker page: still missing from the design**: ratings (★ per session and event, average
      rating; there is no ratings table), event thumbnails (they live in Strapi), the "Log in to
      book" banner for guests, the "At a glance" card (dropped on purpose), and co-speakers on a
      session row (dropped on purpose).
- [ ] **Session page actions**: mount `AddToAgendaButton` (see the agenda section; its API now
      exists). Bookmark is dropped (AGD-5). Register is done.

### 3C. Schedule board (AGD-4)

- [x] **Keyboard drag and drop in the agenda** (AGD-4): done. `ClashGroup` and `BuildAgendaPage` use
      dnd-kit's `KeyboardSensor` with screen-reader announcements and instructions.
- [ ] **Keyboard drag and drop on the organizer schedule board**: still open (checked 2026-12-09).
      `ScheduleBoard.tsx` has only Mouse and Touch sensors. Add `KeyboardSensor` with
      announcements, or a "Move to…" dialog on each block. Today the keyboard route is the Edit
      session form, which works but is not drag and drop. AGD-4 stays In progress until then.

### 3D. Organizer screens still static

- [x] **Attendees tab** `/organizer/events/[eventId]/attendees`: wired to the API (slice 4,
      `EventAttendeeList`, route 5), with search, filters, the day picker and Refresh.
      Export CSV was dropped (not a requirement; the disabled button is removed). Still open:
      the page's comment in `attendees/page.tsx` still says "sample data".
- [ ] **Quick actions** on the event overview (send notification, manage polls, view analytics) are
      switched off (`EventContentCards.tsx`). They come with NOTIF-6, ORG-3, ORG-4 and DASH.
- [x] **Speaker "My sessions"** `/speaker/sessions` and its detail page are wired to real data
      (`GET /api/me/speaker-sessions` through `session_speakers`). The spec has organizers assigning
      speakers, not speakers proposing sessions, so the **submit a session** page
      (`/speaker/sessions/new`, its form, schema, sample data and tests) was deleted on 2026-12-15,
      and My sessions has no create button. Still shown as not available: file upload for materials
      and the live console.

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
      hall row when a session is saved (`session.repository.ts` has no `FOR UPDATE`; the venue side
      does).

## 4. Auth and admin (week 1 leftovers)

- [x] **AUTH-3** profile: `GET` and `PATCH /api/me/profile` (names in `users`; phone, city, postal
      code in `user_profiles`). Done and checked 2026-12-22: `/profile` shows and saves the real
      details; the email address is disabled and the API refuses it (strict body).
- [ ] **AUTH-4** profile photo: `POST` and `DELETE /api/me/profile/avatar`. Built 2026-12-22,
      **waiting for the browser check**. Migration `0027` renames `user_profiles.avatar_url` to
      `avatar_public_id` (applied). Decision: the **attendee's** photo goes straight to
      **Cloudinary** from our route (not Strapi, not Vercel Blob), streamed as the raw request body
      (never held whole in memory), 2 MB, JPEG/PNG/WebP. Only the random public id is stored; the
      server builds the URL. Replace = upload new, save, then delete the old one. Needs
      `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (same account as
      Strapi's). **Who gets what (decided 2026-12-22), by the new permission
      `PROFILE_PERSONAL_MANAGE` (attendee only; run `pnpm db:seed` or the SQL in the chat):**
      an attendee has phone, city, postal code and the Cloudinary photo; a **speaker** has no
      account photo: `/profile` shows and replaces their public speaker photo through the existing
      speaker profile (CMS, upload and replace only, no remove) and no contact boxes; an
      **organizer** and an **admin** have no photo and no contact boxes, only name and password.
      The API enforces it too (403 for the avatar routes and for contact fields; they are hidden
      in GET). The top bar shows a photo for attendees only. Not yet shown: attendee lists, users
      tables, public speaker pages (initials). A speaker who changes their name on `/profile` also
      updates it in Strapi (`speakerService.syncOwnNameToCms`, before Postgres; Strapi down = 503
      and nothing changes).
- [x] **AUTH-5** change password: `PATCH /api/me/password`. A wrong current password is a 400 on
      the field, not 401. One transaction updates it and ends the user's other sessions.
      Done and checked 2026-12-22: keeps the current session, ends the others, uses up old reset
      links, in-app "password changed" notification, 5 wrong guesses per 15 minutes per account.
- [x] **Profile page** `/profile`: the name form, the photo and the password form are wired (React
      Hook Form + Zod, loading, error and success states). Done 2026-12-22. The page shows only
      what works: Profile, Sign-in & security, Appearance. The unbuilt cards (Email notifications
      with disabled switches, and "Not available yet": time zone, two-step verification, device
      list, delete account) were **removed on request** (2026-12-22), not hidden: add each back
      together with its API when it is built. A person has ONE name: saving it on `/profile` or on
      `/speaker/profile` updates Postgres, and the speaker's CMS entry, and refreshes the other
      page and the top bar.
- [ ] **AUTH-8** route protection: `proxy.ts` exists (checked 2026-12-03) but only runs the global
      API rate limit (`matcher: /api/:path*`). Page protection is not added yet: guests to
      `/dashboard`, `/profile`, `/admin/*` go to `/login`; signed-in users on `/login` or `/signup`
      go to `/dashboard`. Only a cookie check in `proxy.ts`; the real check stays in each API route.
- [ ] **BE-7** rate limiting: login, forgot-password, reset-password and resend-otp now use the
      `auth-ip` policy (route config, checked 2026-12-03), and every API has the global limit in
      `proxy.ts`. Still open: the vote routes (with POLL-1), and a check by hand that a blocked
      request answers 429.
- [ ] **ADM-6 to ADM-9** are marked In progress in the catalog: verify and close them.
- [ ] **Admin dashboard on real data** (2026-12-14, feature `dashboard`): four live blocks, four
      requests sent together on mount, each with its own skeleton / error / retry. The sample file
      `admin-overview.sample.ts` is gone: `GET /api/admin/dashboard/charts` (the sign-ups chart,
      events by status and accounts by role in ONE request, `Promise.all` in the service; 8 weeks
      starting on Monday UTC, empty weeks and unused roles filled with zeros) completes the page.
      The other three:
      `GET /api/admin/dashboard/kpis` (all five KPI cards in ONE request; the service counts them
      with `Promise.all`; `?periodDays=7|30|90`, default 30), `GET /api/admin/dashboard/pending-organizers`
      (max 5 oldest + `meta.total`; a row's **View** link opens `/admin/organizers/[id]`, the decision
      stays there) and `GET /api/admin/dashboard/upcoming-events` (next 5 live or upcoming events,
      cancelled and completed never listed). Backend and UI are built and tested. Not run against a
      real database yet (no Docker here): open `/dashboard` as the admin once and check the numbers.
      Open: the period select of the design (the KPI API already takes it; the chart is fixed at 8 weeks);
      "suspended this month" was dropped because `users` has no `suspended_at` column; the design's
      "Recent activity" was left out on purpose.
- [ ] **Organizer review screen** `app/(app)/dashboard/page.tsx` still uses `SAMPLE_APPLICATION`:
      load `GET /api/me/organizer-application` (the route exists). Known gap: an attendee with a
      pending or rejected application sees the attendee home instead of the review screen until this
      is wired.
- [x] **Resend OTP, suspend and resend invite** are done: `POST /api/auth/resend-otp`, suspend and
      reactivate routes with their hooks, and Resend invite on the organizer review and users pages.
- [ ] **Organizers page**: Delete organizer (only while not verified) has an API
      (`DELETE /api/admin/organizers/[organizerId]`) but no button or hook (checked 2026-12-09). The
      Events and Registrations columns stay hidden until the data exists.
- [ ] **Users page**: tab counts (one `count(*) FILTER` query), an Unverified email filter,
      `organizerStatus` per row, "Last active" (needs `users.last_login_at`, which does not exist
      yet; set it at login), and the menu actions Change role and Send password setup link.
- [ ] **User profile page**: "Last active" and Change role (`USER_ROLE_MANAGE`, one role per user).
      The user decided on 2026-10-27 that this page shows the account only (no organizer or speaker
      data). Event registrations and an audit log are open: ask before adding them here.
- [x] **User (attendee) dashboard**: built, see the tracker in section 5 ("Dashboards: progress
      tracker"). Every role's home is now on live data.
- [ ] **Organizer dashboard** (2026-12-15, feature `dashboard`): four live blocks, four requests
      sent together, each scoped to the signed-in organizer from the login (never an id in the URL),
      each with skeleton / error / retry: `GET /api/organizer/dashboard/kpis` (published, draft and
      completed events, registrations and this week's, seats filled %; ONE request, `Promise.all`),
      `GET /api/organizer/dashboard/registrations-chart` (last 14 days + change against the 14 before),
      `GET /api/organizer/dashboard/publish-readiness` ("Ready to publish?": the checklist of the
      draft that starts soonest and has not ended, built by `eventService.getNextDraftReadiness`
      with the SAME `getPublishChecklist` the Publish action enforces; `data: null` when no draft is
      waiting; a CMS outage shows the content item as "could not be checked", not ready, and still
      answers 200) and `GET /api/organizer/dashboard/top-events` ("My events": the 5 events with the
      most registrations). When the draft is ready the card's button links to the event page, where
      the Publish dialog (registration window) lives: publishing from the dashboard itself is not
      built. Built and tested, not yet run against a real database. Removed from the screen on
      purpose: "Needs attention" and "Avg. session rating" (there is no ratings table).
- [x] **UI fixes (2026-12-15)**: side panels that stick while scrolling (agenda, check-in, event
      form, session form, profile settings, organizer review, public session) now stop below the
      sticky top bar (`lg:top-below-header`, `--app-header-height` in `globals.css`) instead of
      sliding under it (plain `lg:top-20`, the top bar is `h-16`; a custom CSS utility was tried
      first and dropped because the dev server never recompiled it; `sticky-panels.test.ts` fails if a
      panel is pinned too high); the top bar got the same side padding as the page (`sm:px-8`); a chart
      card next to a taller card now stretches to its height (`Card` `fill`) instead of leaving a gap,
      on the organizer and the admin dashboards.

## 5. Modules not started or partly started

### Registration and payments (REG-1 to REG-7)

- [x] **Event registration API (REG-1, 2, 3, 4)**. Done and tested: register
      `POST /api/events/[eventId]/registrations` (free or complimentary ticket, seat check and
      unique registration in one transaction, 409 `ALREADY_REGISTERED` on a repeat), my standing
      in one event `GET …/registrations/me`, cancel `DELETE …/registrations/me` (until
      registration closes, also frees the user's session seats), and my tickets
      `GET /api/me/registrations` (paged, `status` and `when` filters). A paid ticket holds the
      seat for 15 minutes and goes on to checkout (see `docs/payment-refund-flow.md`).
- [x] **Registration UI (REG-1 to REG-4)**. Done (slices 1 to 3): `EventRegistrationCard` on the
      event page, `SessionBookingCard` on the session page, the My tickets page `/my-tickets` with
      `TicketDialog` and the cancel dialogs, loading, empty and error states. Check by hand: an
      organizer or admin should not see My tickets (they have no `REGISTRATION_VIEW_OWN`; they use a
      separate user account to attend).
- [x] **Organizer/admin registration APIs**. Done and tested: the attendee list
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
- [x] **Check-in tab (UI)**. Built as the tab "Check-in" (`/organizer/events/[eventId]/check-in`,
      `EventCheckInDesk` with the door in `CheckInDoors`): ticket code entry, the day picker (days
      whose check-in is not open are disabled), result rows with the day and the check-in time, and
      the per-day counts. Not confirmed in the code: the "142 of 250 checked in" badge on the tab,
      so check it by hand. The separate log table was not built: the attendee list on the
      Registrations tab shows the same data. QR scan is BONUS-1.
- [ ] **Remove the event check-in LOG route (`GET /api/events/[eventId]/check-ins`)**. It still
      exists (2026-12-03) and no client calls its GET. Delete the `GET` (keep the `POST` in the same
      file) and the log's repository method, DTO, schemas and tests.
- [x] **Session attendees API and list UI**. Done and tested:
      `GET /api/events/[eventId]/sessions/[sessionId]/attendees`: one row per seat with the
      person, ticket code and `checkedInAt`; the event list's query (`status`, `checkedIn`
      yes/no = pending, `search`, `sort` newest/oldest/name, paging); counts `registered`,
      `cancelled`, `checkedIn` (from the check-in rows, so a session cancelled half-way keeps its
      attendance) and `pending`. A session of another event is a 404. It also has the sort
      `checkedIn` (latest check-in first). The list is on the session page (`SessionAttendeeList`).
- [x] **Event attendee list: pending by day and the log's details**. Done and tested, with the UI on
      the Registrations tab: `GET /api/events/[eventId]/attendees` has an optional `date` (one event
      day, filters the check-in by `event_check_ins.attendance_date`, so "pending on day 2" works and
      `checkedIn`, `checkedInAt`, `checkedInBy` and the counts all mean that day; without it: any day
      and the latest check-in), the sort `checkedIn` (latest check-in first, not checked in last), on
      each row `checkedInBy` (name only) and `checkInMethod`, and `pending` in `meta.counts`. No
      migration.
- [x] **Session booking API and UI**. Done and tested:
      `POST /api/events/[eventId]/sessions/[sessionId]/registrations` (no body, 201 with the
      booking). Needs a live event registration (409 `EVENT_REGISTRATION_REQUIRED`), booking stops
      when the session starts (409 `SESSION_STARTED`) or when registration for the event closes (409
      `REGISTRATION_CLOSED`, the same moment cancelling stops), a repeat is 409 `ALREADY_BOOKED`, a speaker
      of that session is refused (409 `SPEAKER_CANNOT_BOOK`), a paid session holds the seat (201
      `pending_payment` with its `payment`, paid on the checkout page; a speaker of the event books
      it free), a full hall (booked or held seats) is 409 `SESSION_FULL`. The limit is the hall's
      capacity; an online session has no hall and no limit; an in-person or hybrid session with no
      hall yet cannot be booked. A cancelled booking is revived by booking again.
- [x] **Session cancel API and UI**. Done and tested:
      `DELETE /api/events/[eventId]/sessions/[sessionId]/registrations/me` answers the booking as
      `cancelled` (`CancelSeatDialog`). Allowed until registration for the event closes
      (`registrationClosesAt`, or the event start): 409 `CANCELLATION_CLOSED` after. A seat used for
      the session check-in is 409 `ALREADY_CHECKED_IN`; cancelling twice answers the cancelled
      booking; no booking or a session of another event is a 404. "Do I hold a seat?" is
      `bookedSessionIds` of `GET /api/events/[eventId]/registrations/me` (no per-session GET on purpose).
- [x] **Cancelling a SESSION or an EVENT (organizer) already cancels the seats and registrations**
      in the same transaction (`session.repository.cancelSession`, `event.repository.cancelEvent`).
      Both are final (no reopen). Still open for them: tell the attendees (notifications) and
      refund paid tickets and paid sessions once Stripe exists (refunds are built, see the payments
      item below).
- [x] **Session check-in API and door UI**. Done and tested:
      `POST /api/events/[eventId]/sessions/[sessionId]/check-ins` (body is only the ticket code,
      which says who is at the door; organizer for own events, admin for any). Needs a registered
      seat in that session (409 `SESSION_NOT_BOOKED`; a walk-in is not recorded) and the person's
      event check-in of today (409 `EVENT_CHECK_IN_REQUIRED`). One per seat (409
      `ALREADY_CHECKED_IN`). Window: from `SESSION_CHECK_IN_OPENS_HOURS_BEFORE` before the session
      starts (2 in production, a year in `next dev`) until it ends (409 `CHECK_IN_NOT_OPEN` /
      `CHECK_IN_CLOSED`); a cancelled session is 409 `SESSION_CANCELLED`. The door is in
      `CheckInDoors` (slice 7, wired to the API).
- [ ] **Session attendance log**. The counts and the list are on the session page, and the door
      works. Still open: a session check-in LOG (there is no GET route under
      `sessions/[sessionId]/check-ins`, only the POST). Decide whether it is needed, since the
      attendee list covers the same people. Attendance must count from `session_check_ins`, not from
      the booking status, so a session cancelled mid-way keeps its numbers. Also: cancelling an
      EVENT should leave sessions that already ended alone.
- [ ] **Registration window after publish.** Publishing asks for when registration opens and
      closes (both required, from today to before the event starts; `POST /api/events/[id]/publish`
      and the Publish dialog). Still missing (checked 2026-12-03: `updateEventBodySchema` has no
      window fields): change the window on a published event through `PATCH`, so a mistake can be
      fixed, and show the window on the organizer's overview Details card. Events published before
      this have empty dates (open when published, close at the start).
- [x] **Paid registration and refunds (REG-2, 3, 5, 6; `docs/payment-refund-flow.md`)**: done
      (2026-12-09: the refund flow is complete; it uses PaymentIntent + Payment Element, not
      hosted Checkout). Mark REG-5 and REG-6 Done in the catalog. Only the delivery steps below
      are open.
  - Done: the 15-minute seat hold; the checkout page (PaymentIntent + Payment Element, saved or new
    card, 3-D Secure); the verified webhook; the "ask Stripe" sync; the daily sweep that also
    settles a payment whose webhook was lost; refunds of duplicate and stray payments; "Payment
    pending" and "Complete payment" on the event card and My tickets; held seats on the public pages.
  - Paid session seats (Phase 5, same platform fee, migration `0016`, applied). A speaker's ticket
    takes no seat (`ticket_kind = 'complimentary'`, migration `0017`, applied). Event speakers book
    their event's other sessions free.
  - Cancel and refund (Phase 7, migration `0018`, applied). A user's refund was confirmed on Stripe
    test mode on 2026-11-30 by `GET /api/cron/payments/process-refunds` (the local `stripe listen`
    had closed, so the webhook did not arrive; the payment stays `succeeded` until the webhook or the
    job confirms it, then becomes `partially_refunded`). A user's cancel returns the price (the fee
    stays). An organizer's cancel of an event or session returns everything, and is allowed only
    before the start and while registration is open (`EVENT_STARTED`, `SESSION_STARTED`,
    `CANCELLATION_CLOSED`).
  - Refund flow finished and checked by hand (2026-12-09): the `charge.refunded` webhook path, an
    organizer's cancel with the full refund and the user's refund.
  - Still to do: Phase 10, a Playwright test of the payment (TEST-2; the card form is Stripe's
    iframe), and the Vercel setup (the Dashboard webhook destination with its own `whsec_`,
    `CRON_SECRET`, the daily cron).
  - Open decisions: fees on late and duplicate refunds; a user who became a speaker after paying;
    the platform fee, which loses money per ticket at the current fee amount.
- [ ] **Payment history, earnings and platform revenue (REG-7; Phase 8)**.
  - Buyer's Payment history and receipts: built (feature `payment-history`, `/payment-history`,
    `GET /api/me/payment-history`, `GET /api/me/receipts/[id]`). Try it in a browser and check the
    merged SQL against the database (it was never run).
  - Organizer's Earnings `/organizer/earnings` (feature `earnings`) and admin's Platform revenue
    `/admin/revenue` (feature `platform-revenue`): the UI is built, and some screens still run on
    sample data with a Static preview picker. The Stripe Balance, balance transactions and payouts
    are to be learned first (see "Part F" of `docs/stripe-integration-topics.md`).
  - The earnings and revenue APIs are partly built (progress table and checklist in
    `docs/earnings-revenue-api-guide.md`). The admin Overview fees, cost and net and the Transactions
    tab come from the Stripe platform ledger with Stripe's own cursor paging (step 4b, 2026-12-02,
    no new table). The Payouts and Transactions lists of the admin and the organizer use Stripe's
    cursors, with no tab counts. Still to try by hand in the browser.
  - Still to do: the payments inside a payout, CSV exports, the nightly "Matches Stripe" job, a PDF
    receipt, and the "My payments" breadcrumb on Saved cards (still a label; link it to
    `/payment-history`).
- [ ] **Payout accounts (PAY-1): built, a few things left.** Done and tested: onboarding, sync on
      return, the thin-event webhook (tried locally with `stripe listen`), the organizer page
      `/organizer/payout` (connect, continue, fix, refresh, dashboard in a new tab, disconnect, connect
      again, replace), the admin page `/admin/payout-accounts` (real API, five tabs), the public
      `GET /api/platform-fee` for the "How you get paid" card.
  - Run migration `0015_payout_account_history` everywhere (adds `closed_at`, allows many rows per
    organizer with one open).
  - Try **Replace** once in test mode: Stripe needs `applied_configurations` to close a v2 account
    (fixed in the gateway, not yet seen working).
  - Refuse disconnect and replace with 409 while payments are waiting (TODO in the service). The
    checkout service exists now, so this can be done.
  - Disconnect only pauses in our database. Mirroring it to Stripe (deactivate the recipient
    configuration) is optional and untested.
  - Register the thin-event destination on the deployed Vercel URL and set
    `STRIPE_CONNECT_WEBHOOK_SECRET` there.
  - The paid-events card on the design was left out on purpose (no API, counts removed).
  - Sentry is not set up (MON-*): Stripe failures go to the console with `describeError`.
- [ ] **Stripe Customer and saved cards (PAY-2): built, tried only in tests.** Done and tested: the
      Customer made on first need (race-safe), `GET/POST/DELETE /api/me/payment-methods`,
      `…/setup` and `…/setup/complete` (same-card check by fingerprint), the page `/saved-cards`
      (Payment Element in our style, remove, limit of 5, no default card), the 3-D Secure pop-up and
      full-page return, the sidebar link for `PAYMENT_CHECKOUT`. Still to do:
  - Try it by hand in test mode: `4242…`, the 3-D Secure card `4000 0027 6000 3184`, the same card
    twice, remove, and a user with no Customer (empty list).
  - Check in the Stripe dashboard logs that the SetupIntent is card-only (no Bank tab in the form);
    the `allowed_payment_method_types` name comes from the SDK types and was never seen working.
  - Webhook `setup_intent.succeeded` to remove a duplicate when the browser never made the follow-up
    call (with the payment webhook).
  - Speaker is free for their own event and its sessions: done in Phase 5 (a speaker of any session
    of the event books its other paid sessions with no payment).
  - The cardholder name is not shown.
- [ ] **Platform fee page `/admin/platform-fee` (REG-8): try it by hand against Neon** (set a
      fee, schedule one, cancel it, schedule at the same time twice for the 409). The repository
      SQL has never run against Postgres, and the history is now paged on the server
      (`listFeesPage`, `findNextScheduledFee`): try the 5/10/25 page sizes too. The static
      "Fees collected this month" figure was removed (the Platform revenue pages show it).

### Personal agenda (AGD-1, 2, 3, 5)

- [x] `agenda_items` table and migration `drizzle/0022_agenda_items.sql` (2026-12-07; no bookmark
      table, AGD-5 dropped). Key `(user_id, session_id)`, nullable `position` (> 0), index on
      `session_id`. **Migration generated, not applied yet: run `pnpm db:migrate`.**
- [x] **Agenda API built and tested (2026-12-07), not yet run against Postgres** (the dev database
      is hosted Neon; the migration is not applied and no query has run). All need `SCHEDULE_MANAGE`;
      the user always comes from the login. The agenda is by **date across all events** (no event
      filter). - `GET /api/me/agenda?date=YYYY-MM-DD` the agenda of one UTC day, in agenda order. - `POST /api/me/agenda {sessionId}` 201, or 200 when already there; 404 draft/missing, 409
      `SESSION_CANCELLED`, 409 `SESSION_OVER`. Needs a booked seat in the session (409 `SESSION_REGISTRATION_REQUIRED`; same for remove and reorder; `GET /api/me/sessions` still lists every session of the registered events with the user's `seat`, so the page shows Book seat first, then Add). - `DELETE /api/me/agenda/[sessionId]` 204; 404 not in the agenda; 409 `EVENT_ENDED`. - `PUT /api/me/agenda/order {sessionIds}` ranks ONE clash group (all of it, first choice
      first); positions 1..n in one transaction with the agenda row-locked; 404, 409
      `NOT_A_CLASH_GROUP`, 409 `EVENT_ENDED`. - `GET /api/me/sessions[?date=|?q=]` sessions of events the user is registered for (standing
      ticket), published, not ended, sessions not over, today to +1 month (400 outside it; `date`
      and `q` not together; max 500). Each says `inAgenda` and the user's own `seat`. - Files: `src/features/agenda/{schemas,server}`, routes under `app/api/me/agenda` and
      `app/api/me/sessions`. Tests: schemas, DTOs, service, the repository's SQL (a fake driver
      records the statements), and the four routes.
- [ ] **Run the migration and try the API by hand** (`pnpm db:migrate`, then call the routes):
      the repository SQL (seat counts, speaker search, `FOR UPDATE`, the one-statement reorder)
      has only been read, never run.
- [x] **Integrated (2026-12-07)**: `api/agenda-api.service.ts`, hooks (`useGetMyAgenda`,
      `useGetPlannableSessions`, `useAddSessionToAgenda`, `useRemoveSessionFromAgenda`,
      `useReorderAgenda` with an optimistic reorder and rollback, `useIsOnline`), and both pages
      read and write through them (`MyAgendaPage` / `BuildAgendaPage` fetch; `MyAgendaView` /
      `BuildAgendaView` only show). `GET /api/me/agenda` without `date` now answers the whole
      agenda, so My agenda works out the days, totals, clashes and the real `.ics` from it. The
      sample data, the Preview pickers and the guest state are gone (`PermissionGate` covers
      guests). Titles and Book seat link to the session page (`/events/[slug]/sessions/[id]`);
      booking stays on that page.
- [ ] **Try it by hand** once the migration is applied (the pages have only been tested with a
      faked API): add, remove with Undo (it re-adds, so the rank is lost), reorder a clash, the
      overlap dialog, a session with a seat, an ended event, offline.
- [ ] **Mount `AddToAgendaButton` on the real session page** (`SessionBookingCard` area): needs
      the user's agenda state for that session (`GET /api/me/agenda`, `inAgenda`).
- Not in the API (no data yet): "time changed" (`previous`: needs a session history) and
  "attended" (needs a join to `session_check_ins`); the cards support both, nothing sets them.
- Build page limits: it reads every plannable session once (max 500) and searches in the browser;
  the "an event starts later, its sessions appear from..." note was dropped (it needed events the
  API does not send).
- [x] **Google Calendar export built (BONUS-3, 2026-12-09)**: connect (OAuth, encrypted refresh
      token, public callback that takes the user from the one-time state), Sync (creates, updates
      and deletes events from the first choices; a cancelled session is skipped), remove synced
      events, disconnect. A Google event is also deleted when a session leaves the agenda
      (`DELETE /api/me/agenda/[sessionId]`) and when a seat or ticket is cancelled (the agenda row
      goes in the same transaction). Public `/privacy` and `/terms` pages exist for the consent
      screen. Tests are fakes only.
- [ ] **BONUS-3: try it by hand against real Google** (nothing has run against Google or the
      Postgres SQL of `listSyncedEventsOfEvent`): connect, sync two clashing sessions, cancel the
      first choice and sync again (the second must appear), remove from the agenda, cancel a seat,
      cancel a ticket, disconnect. Then mark BONUS-3 Done in the catalog.
- [ ] **BONUS-3: replace the placeholder contact email** `LEGAL_CONTACT_EMAIL`
      (`support@eventsphere.example`) in `src/features/legal/constants.ts` before the pages go to
      Google or to production. Also missing: `/organizer-terms` and `/support` pages.
- [ ] **BONUS-3: auto sync (deferred)**: a toggle, a PATCH route and triggers (add, remove,
      reorder, cancel), promoting a backup when the first choice goes, and re-creating the event
      on Undo.
- [ ] **BONUS-3: small hardening (optional)**: check at start-up that the encryption key is 32
      bytes (a wrong length only shows as a failed connect); a clearer reorder error naming the
      session without a seat; a one-time cleanup of old seatless agenda rows (the dev database is
      hosted Neon, so only with approval).
- [ ] **"Add to my agenda" on the real session page**: `AddToAgendaButton` is built and tested
      (its API exists) but is not mounted on any page yet (checked 2026-12-09). Mount it in the
      `SessionBookingCard` area, using `inAgenda` from `GET /api/me/sessions`.
- [x] **Agenda decisions and state (2026-12-09)**: feature `agenda` (`/my-agenda`,
      `/my-agenda/build`). Reordering applies inside a clash group, so `position` ranks first
      choice and backups. Seats stay in `session_registrations`. Add and reorder need a standing
      session seat; Remove does not. A seat or ticket cancel drops the agenda row in the same
      transaction. Session links in the agenda use the event slug from the API.

### CMS leftovers (CMS-2, CMS-3)

- [ ] Content types for announcements and blog articles in Strapi (only speakers, event pages and
      session details exist), and the secret-protected revalidate route for the CMS webhook (no
      revalidate route exists, checked 2026-12-03).

### Polls (ORG-4, POLL-1 to 5)

Built and verified on branch `feature/pooling` (reviewed 2026-12-07): tables and migration
`0021_polls`, 9 routes (create, list, get, update, open, close, delete, vote, remove vote, plus
the SSE stream and `/api/me/polls`), service rules (booked session seat to vote, cancelled
session or event blocks edit, delete, open and vote), session Polls tab,
attendee `/live-polls`, charts. The live stream now reads Redis change counters instead of
Postgres every few seconds, and the tally is two queries for any number of polls. Catalog:
POLL-1, 2, 5 Done; POLL-3 and ORG-4 In progress. Single choice is built: the service takes exactly
one option for a single-choice poll (`poll.service.ts`) and the partial unique index
`poll_votes_single_choice_unique` backs it in the database.

Added 2026-12-10 (migration `0024`): **several polls can be open in one session** (the
`polls_one_open_per_session` index and `POLL_ALREADY_OPEN` are gone) and **"Close automatically"**.
`POST /api/polls/[pollId]/open` takes an optional `{ closedAt }` that must be after now (400
otherwise; the editor and the new "Open poll" dialog check it too). On an open poll `closed_at` is
that planned time; when it passes, `closeDue` turns the row into `closed` (keeping the planned time
as `closed_at`) wherever a poll is read or voted on, and the live stream re-reads at that moment.
A hand-close sets `closed_at = now`, replacing a planned time that has not come; a poll already
closed answers 409 `POLL_NOT_OPEN`. No cron is involved (the project's cron runs daily).

- [ ] **Apply migration `0024_odd_loki.sql`** (`pnpm db:migrate`) before trying auto-close: the
      new CHECK allows an open poll with a `closed_at`, and the old unique index is dropped there.
- [ ] The overview pages (`LiveNowStrip`, `PollsOverview`) show "one open poll per session" (the
      most recently opened), although a session may have several open at once. The API now exists:
      decide whether to list them all.
- [ ] Extending or removing the closing time of an open poll is not possible (an open poll only
      edits `showResults`); decide if it is needed.

What is left (from the 2026-12-07 review; the number is the review finding):

- [ ] **Repository tests against a real Postgres (#2).** The service tests mock the repository, so
      nothing proves `closeDue`, the deadline check in the vote lock, the new `polls_status_matches_times`
      CHECK, `poll_votes_single_choice_unique`, the `FOR SHARE`
      vote lock or the grouped tally SQL. The project has no test-database setup yet (no
      `docker-compose.yml` in the folder, no repository tests): decide real Postgres (Docker) or
      PGlite, apply `drizzle/*.sql`, then cover double open, concurrent double vote, vote after
      close, multiple-choice voter count, event paging. **POLL-3 becomes Done after this.**
- [ ] **Limit parallel live streams per user (#4, part 1).** A Redis counter with a TTL a little over
      55 s, incremented when a stream opens, decremented when it closes, 429 over the cap (about 3).
- [ ] **Client report of a failing stream (#6, second half).** `onerror` on the `EventSource` and a
      Sentry report once a client reporter exists (MON-\*; today only the server `reportFailure`
      stub exists).
- [x] **Overview pages** (`/speaker/polls`, `/organizer/polls`, `/admin/polls`): wired 2026-12-14 to
      one route, `GET /api/polls/overview`, scoped by the caller's permission (see
      `polls-progress.md`). The sample data is deleted. **Still to do:** run it against a real
      Postgres by hand (the new SQL was never run there: the tests fake the repository), and
      decide whether the speaker's page should also list each poll (the design does; today it is
      counts only). ORG-4 can move to Done after the by-hand check.
- [ ] **Decide `max_choices` (POLL-4 "allowed option limits").** Today the server enforces 2 to 6
      options and a multiple-choice voter may pick 1 to all of them. If the requirement means "at most
      N choices per voter", add a nullable `max_choices` column with a CHECK and move POLL-4 back to
      In progress until then. Not decided yet.
- [ ] Route tests are missing for `GET`/`POST /api/sessions/[sessionId]/polls` (open and close now
      have theirs).
- [ ] Add the poll routes to the API collection (`/api-collection`) and seed a few polls (BE-3).
- [ ] Not decided, left as is: `max_choices` aside, the design's default chart,
      "only organizers and speakers" results, CSV export and Q&A tab are not built (Static badge or
      out of scope).
- [ ] When the PR is opened (`/pr`): this branch also carries PAY-1 (payout schedule), the PWA
      guide, a `core/ui` reformat and a slash-command change. List every commit under its
      requirement ID in the description (review finding #8; no history rewrite).
- [ ] `docs/polls-progress.md` is still a per-module tracker with its own pending boxes. Everything
      above replaces them; delete or shrink it to a done-log once you agree (review finding #11).
- [ ] Review findings you decided to leave: #9 (the `!` on `body.showResults` in `updatePoll`, kept
      as is).

### Notifications and announcements (NOTIF-1 to 7, ORG-3)

- [ ] Notifications table, SSE route with reconnect, reminder job (Vercel Cron, secret-protected),
      registration confirmation, session updates (event cancelled, session moved or cancelled),
      poll announcements, organizer announcements, notification center UI and unread badge
      (`/notifications` is on sample data, and there are no notification routes).

### Dashboards: progress tracker (DASH-1 to 8, BE-6)

Updated 2026-12-15 (speaker built). `/dashboard` picks the home by permission (`DashboardHome.tsx`, most powerful
first: admin, organizer, speaker, attendee, else the organizer review screen). Every live home
sends one request per block, all at once, each with skeleton / error / retry (React Query, one hook
per file, no stale rows). Backend pattern: route → service (`Promise.all` for parallel counts) →
repository, Zod on the response, DTOs, scoped by the login (never an id from the client).

| Dashboard                                 | Status | What is there                                                                                                                                                                   |
| ----------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin                                     | Built  | KPIs (one request), approval queue (5, View link), upcoming events (5, live or upcoming), charts (sign-ups by week, events by status, accounts by role).                        |
| Organizer                                 | Built  | KPIs (one request), registrations per day (14 days), My events (top 5 by registrations), Ready to publish? (real checklist).                                                    |
| Speaker (`SPEAKER_MANAGE_OWN`)            | Built  | KPIs (one request), registrations running total (14 days), to-dos (profile, polls), banner and upcoming sessions (`GET /api/me/speaker-sessions`). Static: average rating only. |
| User / attendee (`REGISTRATION_VIEW_OWN`) | Built  | Banner (event on now, else the next), KPIs (one request), My events (top 5), today's schedule (agenda). Static: Notifications card (empty).                                     |

Built and unit tested, **not yet run against a real database** (no Docker here): open `/dashboard`
as the admin, an organizer, a speaker and an attendee once and check the numbers. Last full run: 685 suites, all passing.

**Spec widgets (Module 9, organizer dashboard): "Built" above is NOT "DASH finished".** Status per
requirement (the catalog has the same):

| ID     | Widget                               | State                                                                                                                                                    |
| ------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DASH-1 | KPI card: total registrations        | In progress: live (organizer KPIs); not yet checked on a real database                                                                                   |
| DASH-2 | Ticket sales, **line chart**         | In progress: built 2026-12-16 (`GET /api/organizer/dashboard/ticket-sales`, `TicketSalesChart`); unit tested, not run on a real database or in a browser |
| DASH-3 | Event attendance, **bar chart**      | In progress: built 2026-12-16 (`.../attendance`, `AttendanceChart`); same: not verified on real data                                                     |
| DASH-4 | Poll participation, **pie chart**    | In progress: built 2026-12-16 (`.../poll-participation`, `PollParticipationChart`); same                                                                 |
| DASH-5 | Session popularity, **donut chart**  | **Skipped on purpose** (decision 2026-12-16): no endpoint, no chart. Stays Todo.                                                                         |
| DASH-6 | Date filtering                       | In progress: one period (7 / 30 / 90 days or custom, IST days, max 366) for the three widgets above                                                      |
| DASH-7 | Interactive charts                   | In progress: tooltips on all three, legend click hides a series or a slice                                                                               |
| DASH-8 | Data refresh                         | In progress: "Refresh" button on the organizer dashboard reads every block again (no timed refetch)                                                      |
| BE-6   | SQL aggregations scoped to organizer | In progress: queries scoped by organizer; no real-database test yet (review finding #6)                                                                  |

Who sees them: the organizer (`ANALYTICS_VIEW_EVENT`, own events only), below "My events" on
`/dashboard`. The spec has no admin or speaker version of these widgets. Decisions taken (defaults,
change them if you disagree): **ticket sales** = gross price of paid event tickets (platform fee
left out, a later refund does not take a sale off its day, session seats not included), per IST day
of payment; **attendance** = registered against people checked in at least once, for the 8 most
recent published events that started in the period; **poll participation** = voters per poll for
polls opened in the period, top 5 plus "Other polls"; the period applies to those three widgets
only (the KPI cards and the 14-day registrations chart stay as they were). Amounts are shown with
`$` (label only, see the currency decision).

- [x] **Speaker "My schedule"** (`SpeakerSchedule.tsx`, page `/speaker/schedule`, menu link under
      Speaking): built 2026-12-16 from the design board "Speaker · My schedule". Permission:
      `SPEAKER_MANAGE_OWN`. Two new routes: `GET /api/me/speaker-schedule/days?scope=` (the IST days
      that have a session, for the dots on the calendar) and `GET /api/me/speaker-schedule?date=&scope=`
      (one IST day, earliest first). `scope=mine` lists the sessions the speaker presents
      (scheduled or cancelled, in a published or cancelled event); `scope=programme` ("Full
      programme") adds the other speakers' scheduled sessions of the published events the speaker
      presents in. The calendar is the shared `DateBar` (moved from the agenda to `src/core/ui`, with
      the IST day helpers in `src/core/format/india-day.ts`; the agenda imports them from there).
      Decisions: days are IST days like the agenda; a cancelled session stays, struck through, with a
      Cancelled badge (an event cancelled shows "Event cancelled"); the page opens on the next day
      with a session. Removed from the design on purpose: "Export to calendar (.ics)". Instead of
      an "Add" button on other speakers' rows, they link to the public session page (adding to the
      agenda needs a booked seat, which the speaker books there). The Organizer notes and Upcoming
      commitments cards were removed (no data behind them). **Offline** (2026-12-16): kept in
      IndexedDB through the same personal persister as the agenda (not the service worker's Cache
      Storage): `speakerSchedulePersistRule` (both queries, registered in `DashboardSession`), the
      page `/speaker/schedule` added to the worker's saved pages (`sw-routes.ts`), and the next 7
      days with sessions fetched ahead while online. Offline, a day that was never opened or fetched
      says "This day isn't saved on this device" (the calendar stays); a refresh that fails with no
      connection keeps the saved copy. The "Available offline" card is **Live** (shows the real last
      sync). The speaker banner's "My schedule" buttons now open `/speaker/schedule` (they opened
      the attendee agenda). Not run against a real database or a real offline browser yet: turn
      the network off in DevTools after opening the page once.

- [x] **User (attendee) dashboard** (`AttendeeHome.tsx`): built 2026-12-15, no sample data left.
      Permission: `REGISTRATION_VIEW_OWN`. One new route, `GET /api/me/dashboard/kpis` (upcoming
      events, sessions booked, polls voted, counted together). The banner and "My events" share one
      call to `GET /api/me/registrations?when=upcoming&status=all&pageSize=10`; today's schedule
      reads the whole agenda (`GET /api/me/agenda`, the same query as the agenda page, kept offline)
      and keeps today's IST day. Decisions: the banner shows the event running now ("Happening
      now", day X of Y) and otherwise the next one with a countdown; My events lists at most 5 (the
      user's own cancelled tickets are dropped, an organizer-cancelled event is shown as cancelled);
      today's schedule shows the first choice of each clash and leaves out cancelled sessions;
      "Sessions booked" counts booked seats in the user's current and upcoming events (the event
      must not be over; a session already over in a running event still counts; a seat held for a
      payment does not); "Polls voted" counts different polls, all time. Removed: Sessions to rate,
      Rate your session, Become an organizer. Still **Static**: the Notifications card (empty,
      until the notifications module exists). Not done: a "View all" link from My events to the
      tickets page for the events beyond the first 5.
- [x] **Speaker dashboard** (`SpeakerHome.tsx`): built 2026-12-15, no sample data left. Permission:
      `SPEAKER_MANAGE_OWN` (the one "My sessions" uses). Routes `GET /api/speaker/dashboard/kpis`,
      `/registrations-chart`, `/todos`; the banner and "Your upcoming sessions" share one call to
      `GET /api/me/speaker-sessions?status=scheduled&pageSize=5`. Decisions: "Under review" is
      gone (sessions are only draft, scheduled or cancelled); the chart is a running total per day
      (UTC) drawn with ECharts (hover for the day, the total and the day's new bookings); to-dos
      are worked out from real data (profile has no bio or photo, upcoming session with no poll),
      nothing is stored, a CMS outage only hides the profile item. The Attendee feedback and Recent
      updates cards were removed (no ratings table, no notifications module). Still **Static**:
      only the Average rating KPI card (shows a dash).
- [ ] **Left over from the spec, not built**: a date filter on the organizer dashboard (DASH-6;
      the KPI API takes `periodDays` for the admin, the organizer one is fixed), pie and donut on the
      organizer dashboard (the admin one has them), and a Refresh button (DASH-7). Quick actions on
      the event overview link to analytics (section 3D).

### PWA (PWA-1 to 5)

- [ ] Manifest, Serwist service worker, cached assets and schedules, previously viewed events
      offline, offline banner and fallback page. Nothing exists in `public/` yet (only the Next.js
      starter SVGs), and Serwist is not installed.

## 6. Quality, monitoring and delivery

- [ ] **Sentry** (MON-1 to 3): not installed. Failures should be reported without personal data.
      One place is ready: `reportFailure` in `src/core/http/report-failure.ts` logs a description
      without the raw error and has a TODO for `Sentry.captureException`.
- [ ] **Error pages and states** (ERR-1 to 4): no `error.tsx`, `global-error.tsx`, `not-found.tsx`
      or `loading.tsx` (checked 2026-12-03), and no offline or network detection.
- [ ] **State** (STATE-1): only one Redux slice exists (`auth-flow`, in `src/redux/slices`). The
      project fetches with React Query and keeps Redux for client state, so decide which of auth,
      profile, events, registrations, notifications, polling and dashboard need a slice, and note it
      in the docs.
- [ ] **Structured logs and request IDs** (BE-8): not done. Failures go through `reportFailure`; add
      request IDs and structured logs there.
- [ ] **Tests**: Playwright does not exist (no `playwright.config`, no e2e folder; TEST-2: sign up,
      login, register for an event, poll, payment, plus the event journey: create, add session,
      publish, find, open). Jest is set up (`jest.config.ts`). Repositories are only covered through
      mocks, so add tests against a test Postgres (TEST-3).
- [ ] **CI and SonarCloud** (SETUP-3, QUAL-1): no `.github/workflows` and no Sonar config exist
      (checked 2026-12-03).
- [ ] **Deploy** (DEP-1): Vercel project, environment variables, migrations on Neon.
- [ ] **Email in production**: `EMAIL_TO` sends every email to one inbox because Resend's test
      sender only delivers to the account owner. Verify a domain, set `EMAIL_FROM` on it and make
      `EMAIL_TO` optional before deploying, or no user receives an email.
- [ ] **Deliverables** (DEL-1, DOD-1): API collection, test report, technical documentation and
      README, and all review comments resolved.
- [ ] **Bonus** (only after every mandatory item): QR check-in, dark mode, infinite scroll,
      sharing, recommendations. Google Calendar export (BONUS-3) is built; see "Personal agenda".

## 7. To verify by hand (needs organizer and admin logins)

- [ ] **Delete a draft end to end**: create a draft with a cover, gallery images, a session and a
      session cover; delete it; Postgres has no event or session rows and Strapi has no page,
      session entries or files.
- [ ] **Hall guard**: an upcoming scheduled session in a hall blocks deactivating the hall and its
      venue (409 naming the hall); cancel it, or use one that has ended, and it works. The SQL
      was checked by rendering it, not against Postgres.
- [ ] **Check-in door**: check a person in at the event door and at a session door (organizer and
      admin); a repeat, a wrong day, and a cancelled ticket each show the right message.

## 8. Housekeeping

- [ ] Review and mark Done in the catalog: AUTH-1, 2, 6, 7, 9 and BE-1 to BE-5 (built, still
      Todo).
- [ ] **Catalog drift (2026-12-09)**: REG-5 and REG-6 say Todo, but they are done (mark them
      Done). AGD-1, 2, 3 are built (mark Done after the hand check). REG-7 says In progress, which is right. REG-1 to REG-4
      are Done, which matches the code. DISC-1, DISC-3, DET-2 and AGD-4 say In progress, which
      matches the open items above.
- [x] New IDs are in the catalog: `VEN-1` admin manages venues and halls, `VEN-2` edit a venue or
      hall, `VEN-3` delete a never-used venue, `DET-3` public session detail page.
- [ ] **Commit the seed work** (`scripts/seed.ts`, `src/db/seeds/`) in its own commit with its
      requirement ID (BE-3). Both paths are hidden from `git status` by `.git/info/exclude`
      (checked 2026-12-03), so remove those two lines before adding the files.

## 9. Next step: try the agenda and Google Calendar by hand (AGD-1 to 4; BONUS-3)

**Where it is (2026-12-09):** the agenda schema, API, hooks and both pages are built and wired
(section 5, "Personal agenda"), and Google Calendar export is built on top of it. AGD-5 is
dropped (no bookmarks). A seat cancel now drops the agenda row, and Remove works for a session
without a seat.

**Next:** run `pnpm db:migrate` if it is not applied (`0022`, `0023`), walk through the "Try it by
hand" items in section 5 and the BONUS-3 run against real Google, replace the placeholder legal
contact email, mount `AddToAgendaButton`, then mark AGD-1, 2, 3 and BONUS-3 Done in the catalog.
AGD-4 waits for keyboard drag and drop on the organizer schedule board.

## 10. Parked: AUTH-3 profile API (not planned yet; profile, avatar and password change wait)

**Goal:** a signed-in user can read and change their own first name, last name, phone, city and
postal code. Email and role stay out of this step.

**Requirement:** AUTH-3 (catalog: Todo). It unblocks the profile page (section 4), which still runs on
`profile.sample.ts`.

**Why now (checked 2026-12-03):**

- `users` (`first_name`, `last_name`) and `user_profiles` (`phone`, `city`, `postal_code`,
  `avatar_url`) already exist in `src/db/schemas/auth.schema.ts`. No migration is needed.
- The route wrapper (`route({ auth: "signed-in" })`) and `GET /api/auth/me` already work.
- The closest existing pattern is the speaker's own profile: `app/api/me/speaker-profile/route.ts`
  (GET and PATCH, no id in the URL, `PER_USER_HEADERS` on the GET, `user-read` and `user-write`
  limits), with `src/features/speakers/server/speaker.service.ts` and `speaker.dto.ts`.

**Concepts (backend):**

- Ownership comes from the login, not the URL: the user id is `currentUser.id`, never a param or a
  body field. [OWASP: Broken access control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/)
- One transaction for two tables: [Drizzle transactions](https://orm.drizzle.team/docs/transactions)
- Create-or-update for a `user_profiles` row that may not exist yet:
  [Drizzle insert, on conflict](https://orm.drizzle.team/docs/insert#on-conflict-do-update)
- Strict Zod objects (unknown keys become an error): [Zod `.strict()`](https://zod.dev/api#strict)

**Concepts (frontend, for the step after):** TanStack Query mutations, to send the PATCH and refresh
the profile:
[TanStack Query mutations](https://tanstack.com/query/latest/docs/framework/react/guides/mutations).

**Files (feature-based; one line each):**

- `src/features/profile/schemas/profile.schemas.ts`: add the API body schema (optional fields, at
  least one, strict) and the response schema. The form schemas are already here.
- `src/features/profile/server/profile.repository.ts`: read the user with its profile row; write the
  names and the profile columns, with the transaction passed in.
- `src/features/profile/server/profile.dto.ts`: map the rows to the response. No password hash.
- `src/features/profile/server/profile.service.ts`: `getOwnProfile(userId)` and
  `updateOwnProfile(userId, body)`; the service owns the transaction.
- `src/features/profile/server/index.ts`: the server barrel (as in `speakers/server`). Do not export
  it from `src/features/profile/index.ts`.
- `app/api/me/profile/route.ts`: GET and PATCH, thin (parse, call the service, respond).
- Tests: `profile.service.test.ts` (mocked repository), route tests in
  `app/api/me/profile/__tests__/` (follow `app/api/me/speaker-profile/__tests__/`), and the schema
  tests in `profile.schemas.test.ts`.

**Step by step (hints, not the full solution):**

1. Read `speaker.service.ts` (`updateOwnProfile`) and `speaker.repository.ts`: copy the shape, not
   the code.
2. Write the body schema: `firstName`, `lastName` (1 to 100), `phone` (up to 32), `city` (up to 100),
   `postalCode` (up to 20). Trim the text. Use `.strict()` and a refine "at least one field".
3. Repository: `findProfileByUserId`, `updateUserNames(tx, …)`, and `upsertUserProfile(tx, …)` with
   `onConflictDoUpdate` on `user_id`.
4. Service: one transaction. Write the names if they were sent, write the profile fields if they
   were sent, then read back through the DTO.
5. Route: GET with `PER_USER_HEADERS` and the response parsed; PATCH with `parseBody` and
   `user-write`.
6. Tests: the schema rejects `email` and `role` and an empty body; the service sends only the sent
   fields to the repository and returns "not found" for a missing user; the route gives 401 without a
   session, 400 for a bad body, and 200 with a DTO that has no hash.
7. Run lint, typecheck and the tests.

**Pitfalls:**

- An id from the body or the URL lets one user change another user's profile. The route uses only
  `currentUser.id`.
- Letting the client send `email`, `role` or a password hash: `.strict()` answers 400, and the DTO
  never carries the hash.
- Two writes without a transaction: the names save but the profile fields fail on an error.
- A missing `user_profiles` row (an account created by an admin has none until the first save):
  upsert, do not update.
- Absent, `""` and `null` mean different things. Recommended: absent = leave it, `""` = clear it
  (store null). Say so in a comment.
- Do not log the body (it holds personal data). Report a server failure with `reportFailure`.

**Acceptance criteria (AUTH-3):**

- GET returns the user's own first name, last name, email, phone, city and postal code. No other
  user's data is ever returned.
- PATCH with only `city` changes only `city`. Names stay as they were.
- An unknown field, an empty value, a value too long or an empty body gives 400 with field errors.
- No session gives 401. The `user-write` limit applies.
- No password hash, token or raw row appears in any response.
- Tests, typecheck and lint pass. Catalog AUTH-3 becomes Done after the check.

**Decisions (my recommendation; tell me if you want otherwise):**

1. Unknown fields: reject with 400 (`.strict()`), do not drop them silently.
2. Phone: free text up to 32 characters, no format check for now (E.164 can come later).
3. An empty string clears an optional field (stored as null); an absent field is left alone.
4. Email is shown but not editable here: changing it needs a verification step, which is a later task.

**After AUTH-3, in this order:** AUTH-4 avatar (Cloudinary, streamed straight from our route;
decided 2026-12-22, see section 4), AUTH-5 password (one transaction also ends the user's other sessions), then the
profile page wired to the API (form, hook, loading, error and success states), then AUTH-8 page
protection.

**Status:** parked on 2026-12-07 (profile, avatar and password change are not planned yet). The
guide above stays valid; start it by saying "Implement it" when you want it.

## BONUS-1: QR check-in, left to verify by hand

Built and covered by tests on 2026-12-09 (ticket QR in `TicketDialog`, camera in `CheckInScanner`,
status panel on the right of the door, `method: "manual" | "qr_scan"` stored on both doors). Jest
cannot use a camera, so these are still to check on a real device before BONUS-1 becomes `Done`:

- [ ] Open the check-in page on a phone over HTTPS (the camera needs a secure page; `localhost` is
      the only plain-http exception). Start the camera, allow it, scan a ticket QR from My tickets
      on a second screen: the person is checked in and the card on the right says "Scanned".
- [ ] Scan a second ticket while the first one's request is still running (slow the network in dev
      tools): both are answered, in order, and the camera never stops.
- [ ] Hold one QR steady in front of the camera for 10 seconds: only one request is sent.
- [ ] Try a QR that is not a ticket (any website): the note appears, nothing is sent.
- [ ] Deny the camera permission: the error box says what to do and the code box still works.
- [ ] A printed or on-screen QR in dark mode scans (the QR is always black on white).
