# EventSphere – Polls progress tracker

Tracks Module 7 (live polling): ORG-4, POLL-1 to POLL-5, plus the poll part of NOTIF-4 and DASH-4.
Tick a box only when the step is done **and** tested. Update the catalog status in
[requirements-catalog.md](requirements-catalog.md) when a requirement is fully verified.

Started: 2026-12-03. Mode: **Build** (schema, repository, service, routes, tests). UI wiring: not started.

## 0. Decisions

- [x] Who may see and vote: a person with an **active session registration** (`session_registrations.status = registered`) for the poll's session. **Changed 2026-12-04** from the event registration: an event ticket alone is not enough any more. No session check-in needed.
- [x] Every session needs a booking: the session form has **no "must book a seat" option** and the create and update requests **do not take `requiresRegistration` any more** (an old client that sends it is ignored). `sessionRepository.createSession` always stores `requires_registration = true`; an edit never changes it. The column and the field in the responses stay. Old rows with `false` may still exist; screens that read the field still handle them.
- [x] A speaker is "assigned" through `session_speakers` → `speaker_profiles.user_id`.
- [x] A user may **remove their vote** while the poll is open and vote again (`DELETE /votes`, then `POST /votes`). A second vote without removing the first is a 409 `ALREADY_VOTED`.
- [x] Results: managers always (not drafts); attendees while open only if `show_results`, and always once closed. Included in the poll answer (no separate results route).
- [x] A draft can change fully; an open poll only `show_results`; a closed poll nothing. Only drafts are deleted.
- [ ] **Open:** `max_choices` for multiple choice (POLL-4 "allowed option limits"). The schema you gave has no column, so today a multiple-choice voter may pick 1 to all options. Add a nullable `max_choices` column + CHECK later if wanted.
- [ ] **Open:** drop the `rating` kind from the sample UI (the schema has only single and multiple choice).

## 1. Permissions (checked 2026-12-03)

| Permission                                  | In catalog | In role seed                    | Checked in                                      |
| ------------------------------------------- | ---------- | ------------------------------- | ----------------------------------------------- |
| POLL_VIEW                                   | yes        | user, speaker, organizer, admin | route wrapper (GET routes)                      |
| POLL_VOTE                                   | yes        | user, speaker                   | route wrapper + service `assertCanVote`         |
| POLL_CREATE_ASSIGNED / POLL_MANAGE_ASSIGNED | yes        | speaker                         | service, plus "presents this session"           |
| POLL_CREATE_EVENT / POLL_MANAGE_EVENT       | yes        | organizer                       | service, plus verified organizer owns the event |
| POLL_CREATE_ALL / POLL_MANAGE_ALL           | yes        | admin                           | service                                         |

- [x] All 8 `POLL_*` codes exist in the catalog and the role seed. **No new permission needed.**
- [x] Access helpers live in `poll.service.ts`: `canManagePollsInSession`, `assertCanManagePollsInSession`, `resolvePollAudienceRole`, `assertCanVote`.

## 2. Schema and migration

- [x] `src/db/schemas/polls.schema.ts` (enums, `polls`, `poll_options`, `poll_votes`, relations, record types), exported from the schema index.
- [x] Constraints: status/time check (an open poll may carry its planned `closed_at`; several open polls per session since migration 0024), `(session_id, status)` index, unique `(poll_id, lower(label))` and `(id, poll_id)`, composite FKs on votes, single-choice partial unique index.
- [x] Migration `drizzle/0021_polls.sql` generated and read.
- [ ] **`pnpm db:migrate` not run yet** (waiting for your OK; check which database `POSTGRESS_DB_URL` points to).
- [ ] Try the constraints by hand once migrated (second open poll, second single-choice vote, option from another poll).
- [ ] Seed: a few polls with options for seeded sessions (BE-3).

## 3. API (Route Handlers → service → repository, Zod on both sides)

| #   | Route                                                   | Who                                              | Status |
| --- | ------------------------------------------------------- | ------------------------------------------------ | ------ |
| 1   | `POST /api/sessions/[sessionId]/polls` create draft     | speaker (assigned), organizer (event), admin     | [x]    |
| 2   | `GET /api/sessions/[sessionId]/polls` list              | registered attendee, session manager             | [x]    |
| 3   | `GET /api/polls/[pollId]` one poll (+ results, my vote) | same as 2                                        | [x]    |
| 4   | `PATCH /api/polls/[pollId]` update                      | session manager                                  | [x]    |
| 5   | `POST /api/polls/[pollId]/open` and `/close`            | session manager                                  | [x]    |
| 6   | `DELETE /api/polls/[pollId]` (drafts only)              | session manager                                  | [x]    |
| 7   | `POST /api/polls/[pollId]/votes` vote                   | registered attendee (POLL_VOTE)                  | [x]    |
| 8   | `DELETE /api/polls/[pollId]/votes` remove my vote       | registered attendee (POLL_VOTE), poll still open | [x]    |
| 9   | `GET /api/sessions/[sessionId]/polls/stream` live (SSE) | same as 2; results only when allowed             | [x]    |

- [x] Repository, service, DTOs (no raw rows, no creator id, no other person's vote), Zod request and response schemas.
- [x] Errors: 404 foreign session or poll, 403 wrong role / `REGISTRATION_REQUIRED`, 409 `POLL_NOT_OPEN`, `POLL_NOT_DRAFT`, `ALREADY_VOTED`, `NO_VOTE`, `SESSION_CANCELLED`.
- [x] Service unit tests (`poll.service.test.ts`) and votes route test.
- [ ] Route tests for the other routes (create, list, get, patch, delete, open, close): 401 / 403 / 400 / happy path.
- [ ] Repository integration tests against a test database (needs the migration applied).
- [ ] Add the routes to the API collection (`/api-collection`).
- [ ] **Decided 2026-12-04, to build and explain when wired:** the attendee's "get all polls" list (today `listPolls` returns one session's polls as a flat array) must
  1. take the **status as a query string** (`?status=open|closed|...`, Zod-parsed, with a default),
  2. be **paginated**, and
  3. return the polls **grouped by event, then session** (what `/live-polls` shows), not a flat array.
     New route, e.g. `GET /api/me/polls?status=&page=&pageSize=` (the per-session route stays for the session tab and the SSE stream). Open design question to settle first: paginate **events** (each with all its polls) or **polls** (grouped after the page is cut). Needs a new response schema (`eventGroups[] → sessions[] → polls[]` + page info) and repository query joined over `event_registrations`.

## 4. Frontend (after the API exists)

- [x] `usePollsStream(sessionId)` hook: one `EventSource`, Zod-parsed messages written into the `pollQueryKeys.list(sessionId)` cache, closed on unmount (tested with a fake `EventSource`).
- [x] `useGetSessionPolls` (React Query list on the same key) so the page has data before the first stream message and a fallback when the stream is down.

- [~] API wiring (React Query + `poll-api.service.ts`, Zod-parsed) replacing the sample data, **one screen at a time** (started 2026-12-04):
  - [x] **Session Polls tab** (speaker / organizer / admin): `api/poll-api.service.ts` (list, create, update, open, close, remove), hooks `useGetSessionPolls`, `useCreatePoll`, `useUpdatePoll`, `useOpenPoll`, `useClosePoll`, `useDeletePoll`, `utils/poll-errors.ts` (codes → words); live results through `usePollsStream`; badge **Live**. Needs no new backend route.
  - [x] **Attendee poll page** `/live-polls/[pollId]`: **WIRED 2026-12-04.** `GET /api/polls/[pollId]` now answers `PollDetailDto` = the poll for the caller **plus** `event` (title, dates, zone, venue) and `session` (title, times, hall, speakers, room size), read by one shared repository helper (`loadSessionDetails`, also used by the list). `useGetPoll`, `useCastVote`, `useRemoveVote` (the vote's answer is laid over the page, event and session kept, then every polls list reloads); the live stream also writes into the page's cache while the poll is open, so results move live. 403 → "Book a seat to see this poll", 404 → "Poll not found", other → Try again. The sample data and the client-side vote simulation are deleted.
  - [x] **Attendee list** `/live-polls`: **API built and WIRED 2026-12-04** (`useGetMyPolls` = `useInfiniteQuery`, tabs Live now / Closed, sort newest/oldest, "Show next 5 events", skeleton on a new tab; the Event filter has no API parameter and stays as a disabled select marked Static; the old To vote / Voted / Missed tabs are replaced by the status tabs, the per-poll "To vote / You voted" badges stay). The rows still open `/live-polls/[pollId]`, which is **sample data** (see "Attendee poll page" above), so a real poll id shows "Poll not found" there until that page is wired. `GET /api/me/polls?status=open|closed&order=newest|oldest&page&pageSize` → `data` = events → `sessions[]` → `polls[]`, `meta` = `{page, pageSize, total (events), totalSessions, totalPolls}`. Paged by EVENT (a group is never cut): `pollRepository.listMyPollEvents` = totals + page of event ids (`GROUP BY event`, `ORDER BY max(opened_at)`) → polls of those events → sessions/speakers/options → stitched in code. Reach = a `registered` session seat. Screen still to wire (`useGetMyPolls`, the list needs to read this shape).
  - [x] **Overviews** (speaker, organizer, admin): **API built and WIRED 2026-12-14.** ONE route, `GET /api/polls/overview?status=all|live|upcoming|closed&eventId&organizerId&withPolls&page&pageSize` (`pollOverviewService` + `pollOverviewRepository`, Drizzle). Which sessions come back is decided by the caller's permission, never by the URL: `POLL_MANAGE_ALL` every session, `POLL_MANAGE_EVENT` the sessions of the caller's own (verified) organizer profile, `POLL_MANAGE_ASSIGNED` the sessions they present; `organizerId` is read for the admin only. It lists SCHEDULED sessions of PUBLISHED events, paged by EVENT (5 per page, "Show next 5 events"), and answers ISO times (the UI formats them in the event's zone through `toOverviewEvents`). `meta` carries the tab counts, the figures of the top cards (over every session in reach, not the page) and the Event select's choices; the admin's Organizer choices come from the organizers API. Due polls are closed first (`closeDue`), like the attendee list. The tab is `live` / `upcoming` by the session's time and **`closed` = a session with at least one closed poll** (by the poll's status, not the session's or event's end; there is no "ended" poll state; the tabs overlap). `withPolls=true` (sent by the **organizer's and the admin's pages**, not the speaker's) leaves out sessions with no poll. `useGetPollOverview` (infinite query), `useGetOverviewOrganizerOptions`.
  - [x] **Speaker session page** `/speaker/sessions/[id]`: **WIRED 2026-12-04** with `GET /api/me/speaker-sessions/[sessionId]` (own sessions only, 404 otherwise): the session, everyone presenting (`isYou` marks the caller), seats, a 7-day registration trend (bookings per day in the event's zone, zero-filled) and, once over, the check-in count. Hook `useGetMySession`. Co-speakers show their role only (no accepted/pending invitation exists); the **About**, **Materials** and the layout/AV line of **Room & logistics** have no source yet and stay as cards marked **Static**; the Polls tab now gets the real session, the event's time zone, the room size and `eventDraft` / `sessionDraft`. The old sample sessions and `SessionItem` types are deleted. History: **The list API is built and "My sessions" is WIRED 2026-12-04** (`GET /api/me/speaker-sessions`, in the sessions feature: `?status=all|scheduled|draft|cancelled|past&search&eventId&type&sort=date|registrations&page&pageSize`; `meta` also has the tab `counts` and the `events` for the select; SPEAKER_MANAGE_OWN, own sessions only; `useGetMySessions`, debounced search, skeleton on every new choice). Changed from the design because the database has no such value: the **Under review** tab became **Cancelled**, **Lightning** is gone from Formats (talk, workshop, panel, keynote), search is by title only, times show in the event's own zone (not UTC). Still to do: a one-session read for the detail page, because a row of "My sessions" opens `/speaker/sessions/[id]`, which is sample data, so a real id shows "Session not found" there. Until then, its Polls tab now asks the API about a sample id and shows "We couldn't find this poll or session". It works on the organizer / admin session page (a real session).
- [x] Results charts: bar, pie, donut with ECharts (POLL-5), in `PollResultsView`.

### 4A. UI plan (design canvas "EventSphere", poll boards, 2026-12-03)

Where polls live (from the design): inside a session as tabs **Attendees · Polls** (the design's Q&A tab is out of scope) for speaker, organizer and admin (no stand-alone create page), plus one overview page per role.

| Slice | Screens (design board)                                                                                                                                                                                                                                                                                                                      | Status |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1     | Shared kit: poll types aligned with `PollDto`, sample data, status badge, results view (bar / donut / pie / table), vote card. Done: types, bars, vote form, badge, sample data, `PollResultsView` (Chart bar / pie / donut with ECharts, Table), `SegmentedControl`                                                                        | [x]    |
| 2     | Attendee: Live polls list `AttendeePolls`, Vote `AttendeePollVote`, Results after voting `AttendeePollVoted` (with remove vote)                                                                                                                                                                                                             | [x]    |
| 3     | Session Polls tab + Create poll + Edit open poll + Results (`SessionPolls*`, `OrgSessionPoll*`, `AdminSessionPoll*`: one set of components, only the sidebar and breadcrumb differ). Done: `SessionPollsPanel` as a **Polls tab** of the speaker session page (Overview · Polls) and the organizer / admin session page (Attendees · Polls) | [x]    |
| 4     | Overview pages: `SpeakerPolls`, `OrgPolls`, `AdminPolls` (KPI cards, live-now strip, one card per event, filters). Done: one `PollsOverview` component with a `role`; pages `/speaker/polls` (replaced), `/organizer/polls`, `/admin/polls`; a row opens the session's Polls tab (`?tab=polls`)                                             | [x]    |
| 5     | ~~Q&A tab~~ **Out of scope**: polls only. No Q&A tab, buttons or counts. The old `AudienceQuestions` component and its sample data **were removed** with the old page (2026-12-04)                                                                                                                                                          | [-]    |
| 6     | Poll states from the two states sheets (`SessionPollStates`, `PollOverviewStates`), poll parts only: loading, empty, error, not registered, closed, no results yet                                                                                                                                                                          | [ ]    |

Differences between the design and the backend (decide before wiring):

- Design says votes "cannot be changed"; the backend lets a person **remove their vote while the poll is open** (your decision). UI follows the backend.
- Design allows **2 to 8 options**; backend and UI keep **2 to 6** (decided 2026-12-04: do not raise it).
- Design lets the speaker **fix the wording of an open poll**; the backend only lets an open poll change `show_results`. UI follows the backend: question, options and type are locked once open.
- Design has **"up to N" choices**, **default chart** (bar / pie / donut), and the results option **"Only organizers and speakers"**: none exist in the schema. Shown off with a **Static** badge until columns are added (`max_choices`, `default_chart`, a third results mode). **Auto close is built** (2026-12-10): the planned time is `closed_at` of an open poll.
- Design has "added by you / by the organizer", "open for 02:14" and "Download CSV" / "Duplicate": not built (the DTO has no creator, no live timer, no export route).
- Design says pie and donut are for **single choice only**; multiple choice uses bars.
- Design says unique `(poll_id, user_id, option_id)`: already what the schema does (plus the single-choice partial index).
- Q&A (audience questions): **not built**, out of scope for this work.
- Old `/speaker/polls` page and sidebar item were **removed completely** (2026-12-04): a speaker reached polls only through the Polls tab of each of their sessions. **Reversed 2026-12-14 (the user asked for it):** the speaker has a Polls overview again at `/speaker/polls` (sidebar "Polls" under Speaking, `POLL_MANAGE_ASSIGNED`), a row opens `/speaker/sessions/[id]?tab=polls`. `OverviewRole` is `organizer | admin | speaker`. The speaker's rows are counts only (the design's `SpeakerPolls` also lists each poll under its session: not built, `?include=polls` would add it).

## 5. Requirement status

| ID      | Requirement                                      | Status                                         |
| ------- | ------------------------------------------------ | ---------------------------------------------- |
| ORG-4   | Organizer creates and manages polls              | API built, UI Todo                             |
| POLL-1  | Answer questions and submit votes                | API built, UI Todo                             |
| POLL-2  | View results                                     | API built (inside the poll), UI Todo           |
| POLL-3  | Single choice, one vote per user (DB constraint) | Partial: built, not yet run on a real database |
| POLL-4  | Multiple choice, option limits server-side       | Partial: no `max_choices` column yet           |
| POLL-5  | Dynamic charts: bar, pie, donut                  | Todo                                           |
| NOTIF-4 | Poll announcements (week 6, after SSE)           | Todo                                           |
| DASH-4  | Poll participation pie chart (week 7)            | Todo                                           |

## 6. Done log

- 2026-12-03: tracker created.
- 2026-12-03: schema + migration 0021 (`polls.schema.ts`, `drizzle/0021_polls.sql`).
- 2026-12-03: repository, DTOs, service, Zod schemas, 7 route files, service and votes-route tests. `pnpm typecheck`, `pnpm lint`, `pnpm test` (502 suites) pass.
- 2026-12-03: migration 0021 fixed (unique indexes moved before the composite foreign keys) and applied.
- 2026-12-03: live results over SSE: `app/api/sessions/[sessionId]/polls/stream/route.ts` (checks access first, re-reads every 3 s, sends only on change, ping otherwise, ends at 55 s), `usePollsStream` hook, route and hook tests.

- 2026-12-03: attendee UI on sample data (Static): `/live-polls` list and `/live-polls/[pollId]` vote and results, with remove-my-vote, sidebar link "Live polls". Options stay 2 to 6 as in the backend. 506 suites pass.
- 2026-12-04: session Polls tab on sample data (Static): `SessionPollsPanel`, `PollEditor` (create / edit, phone preview), `SessionPollCard`, `SessionPollResults`, `PollResultsView` (ECharts bar / pie / donut + table; pie and donut for single choice only), pure rules in `utils/session-polls.ts`, `PieChart` added to `EChart`. Plugged into the speaker and organizer / admin session pages through `SessionTabs`. Options stay 2 to 6. 509 suites pass.
- 2026-12-04 (change from the user): **lists show only a list of polls, not options or results.** Attendee `/live-polls` = one row per poll (`AttendeePollRow`, a link) that opens `/live-polls/[pollId]` where the person votes and sees results; the list no longer votes. Session Polls tab = one row per poll (`SessionPollRow`) that opens `SessionPollDetail` (draft: options + Open / Edit / Delete; open: live results + Close / Edit; closed: final results). Replaces `AttendeePollCard`, `SessionPollCard` and `SessionPollResults`. Same for speaker, organizer and admin. The overview pages of slice 4 must follow the same rule (rows, not cards with results).
- 2026-12-04: **slice 4, overview pages** (Static): `PollsOverview` (`role` = speaker / organizer / admin) with `OverviewKpis`, `LiveNowStrip`, `OverviewEventCard` (a compact row per session, never polls or results) and the loading / error / empty states; pure figures and filters in `utils/polls-overview.ts`; pages `/speaker/polls` (replaced), `/organizer/polls`, `/admin/polls`; sidebar "Polls" for each role; `SessionTabs` opens on Polls for `?tab=polls`. Removed: `LivePollsPage`, `AudienceQuestions`, `PollCreateForm`, `PollList`, `PollResults`, `poll.types`, the old sample data and their tests; `poll-form.schema.ts` became `poll-limits.ts`.
- Static limits of the overviews: organizer and admin rows use made-up event and session ids, so they open "not found" until the API gives real ones (the speaker's rows open the speaker's sample sessions). Left out of the design: "By event / By organizer" grouping, "Show all 24 sessions" paging, "Show cancelled / draft events" (all come with the API), "Next up" in the nothing-live state, and every Q&A figure.
- 2026-12-04: **session Polls tab wired to the API** (badge now **Live**): list, create, edit, open, close and delete are requests; open polls update through the SSE stream. An open poll's edit sends only `showResults` (the API answers 409 to anything else). Creating with "Open now" is two requests (create, then open): if only the second fails, the poll stays as a draft and the screen says so. The settings the API has no field for stay **Static**.
- 2026-12-04: **Refresh on the session Polls tab** (list and a poll's detail): `useRefresh` + `RefreshButton`, skeleton until the polls are read again, so a speaker, organizer or admin can pull the latest results without waiting for the live stream. **Attendee list and My sessions wired** (see above). 521 suites / 7,891 tests pass.
- 2026-12-04: **new rule: a poll opens only in a published event and a scheduled session** (`assertSessionCanOpenPoll`: 409 `EVENT_NOT_PUBLISHED` / `SESSION_NOT_SCHEDULED`; cancelled keeps `SESSION_CANCELLED`). Drafting a poll earlier is still allowed. The Polls tab says why Open is off (`eventDraft` / `sessionDraft` in `SessionPollContext`), on the organizer, admin and speaker session pages. Both detail pages wired (above). 524 suites / 7,964 tests pass.
- Static limits of the attendee screens (history, from before the wiring): a vote on the detail page is not shown on the list afterwards (each page reads the sample on its own); "Remove my vote" is the backend's rule, not the design's.
