# EventSphere – Polls progress tracker

Tracks Module 7 (live polling): ORG-4, POLL-1 to POLL-5, plus the poll part of NOTIF-4 and DASH-4.
Tick a box only when the step is done **and** tested. Update the catalog status in
[requirements-catalog.md](requirements-catalog.md) when a requirement is fully verified.

Started: 2026-12-03. Mode per step: _(Learn / Build, fill in when chosen)_.

## 0. Decisions (fill in before step 1)

- [ ] Who may vote when a session has `requires_registration = false` (no `session_registrations` row)?
      Options: (a) the user has an active **event** registration, (b) only sessions that require a booking can have polls.
- [ ] Must the voter be **checked in** to the session, or is a `registered` booking enough?
- [ ] Is a speaker "assigned" through `session_speakers` (speaker_profiles.id), as in `SESSION_MATERIAL_UPLOAD_ASSIGNED`?
- [ ] Rating polls: the sample UI has a `rating` kind; the schema only has `single_choice` and `multiple_choice`. Drop it from the UI.
- [ ] Max options per poll and the `max_choices` rule for multiple choice (the schema has no column for it yet: POLL-4 asks for "allowed option limits").

## 1. Permissions (checked 2026-12-03)

| Permission                                  | In catalog | In role seed                    | Note                                                            |
| ------------------------------------------- | ---------- | ------------------------------- | --------------------------------------------------------------- |
| POLL_VIEW                                   | yes        | user, speaker, organizer, admin | ok                                                              |
| POLL_VOTE                                   | yes        | user, speaker                   | organizer/admin get it through the base `user` role             |
| POLL_CREATE_ASSIGNED / POLL_MANAGE_ASSIGNED | yes        | speaker                         | needs the "assigned to this session" check in the service       |
| POLL_CREATE_EVENT / POLL_MANAGE_EVENT       | yes        | organizer                       | needs the "organizes this event" check (and verified organizer) |
| POLL_CREATE_ALL / POLL_MANAGE_ALL           | yes        | admin                           | ok                                                              |

- [x] All 8 `POLL_*` codes exist in `src/core/auth/permission-catalog.ts` and `src/db/seeds/data/role-permissions.ts`.
- [ ] Decide whether a missing permission is needed (see "Open question" in the chat: reset votes, results visibility). No new permission is required for the planned API.
- [ ] Add an access helper `poll-access.ts` (like `event-access.ts`): speaker assigned / organizer owns the event / admin any.

## 2. Schema and migration

- [ ] `src/db/schemas/polls.schema.ts`: enums `poll_type`, `poll_status`; tables `polls`, `poll_options`, `poll_votes`; re-export from `src/db/schemas/index.ts`.
- [ ] Constraints: time check (draft / open / closed), partial unique index (one open poll per session), `(session_id, status)` index, unique `(poll_id, lower(label))` and `(id, poll_id)`.
- [ ] `poll_votes`: composite FK `(option_id, poll_id)` to `poll_options(id, poll_id)`; `poll_type` copy with composite FK `(poll_id, poll_type)` to `polls(id, type)`; partial unique `(poll_id, user_id)` where `poll_type = 'single_choice'`; unique `(poll_id, user_id, option_id)`.
- [ ] Custom SQL (lower(label) index, partial indexes, composite FKs) written into the migration by hand where Drizzle cannot express it.
- [ ] `pnpm db:generate`, read the SQL, `pnpm db:migrate`.
- [ ] Relations and `$inferSelect` types exported.
- [ ] Seed: a few polls with options for seeded sessions (BE-3).

## 3. API (Route Handlers → service → repository, Zod on both sides)

| #   | Route                                                                             | Who                                                     | Status |
| --- | --------------------------------------------------------------------------------- | ------------------------------------------------------- | ------ |
| 1   | `POST /api/sessions/[sessionId]/polls` create (draft, with options)               | speaker (assigned), organizer (event), admin            | [ ]    |
| 2   | `GET /api/sessions/[sessionId]/polls` list                                        | registered attendee, assigned speaker, organizer, admin | [ ]    |
| 3   | `GET /api/polls/[pollId]` one poll (+ results when allowed)                       | same as 2                                               | [ ]    |
| 4   | `PATCH /api/polls/[pollId]` update (draft: question, type, options, show_results) | manager                                                 | [ ]    |
| 5   | `POST /api/polls/[pollId]/open` and `/close`                                      | manager                                                 | [ ]    |
| 6   | `DELETE /api/polls/[pollId]`                                                      | manager, drafts only                                    | [ ]    |
| 7   | `POST /api/polls/[pollId]/votes` vote                                             | registered attendee (POLL_VOTE)                         | [ ]    |
| 8   | `GET /api/polls/[pollId]/results`                                                 | see "results visibility" rule                           | [ ]    |

- [ ] Repository (`poll.repository.ts`), service (`poll.service.ts`, owns transactions), DTOs (no raw rows), Zod request/response schemas.
- [ ] Domain errors mapped: 404 for a foreign session or poll, 403 wrong role, 409 for "poll not open", "already voted", "another poll is open", "not a draft".
- [ ] Tests: service unit tests (mock repo), route tests per route (401, 403, 404, 409, happy path).

## 4. Frontend (after the API exists)

- [ ] RTK Query endpoints in `src/features/polls/api` (Zod-parsed), replacing `polls.sample.ts`.
- [ ] `LivePollsPage` / `PollCreateForm` / `PollList` wired to the API (speaker `/speaker/polls`, organizer `/organizer/...`).
- [ ] Attendee view: answer a poll on the session page, see "voted" state, loading / empty / error states.
- [ ] Results charts: bar, pie, donut with ECharts (POLL-5).

## 5. Requirement status

| ID      | Requirement                                      | Status |
| ------- | ------------------------------------------------ | ------ |
| ORG-4   | Organizer creates and manages polls              | Todo   |
| POLL-1  | Answer questions and submit votes                | Todo   |
| POLL-2  | View results                                     | Todo   |
| POLL-3  | Single choice, one vote per user (DB constraint) | Todo   |
| POLL-4  | Multiple choice, option limits server-side       | Todo   |
| POLL-5  | Dynamic charts: bar, pie, donut                  | Todo   |
| NOTIF-4 | Poll announcements (week 6, after SSE)           | Todo   |
| DASH-4  | Poll participation pie chart (week 7)            | Todo   |

## 6. Done log

_(add one line per finished step: date, what, files)_
