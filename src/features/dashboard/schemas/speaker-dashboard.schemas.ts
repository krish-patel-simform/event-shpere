import { z } from "zod";

//* The speaker's dashboard is read with one request per block, sent together by the page. Every
// number is about the signed-in speaker's OWN sessions (the ones `session_speakers` links to their
// speaker profile): the server finds the speaker from the login, never from the URL or a query,
// so one speaker can never read another's figures. The sessions list and the "next session"
// banner reuse GET /api/me/speaker-sessions, so they have no schema here.

/** How many days the registrations chart shows, today included. */
export const SPEAKER_DASHBOARD_CHART_DAYS = 14;

/** How many "prepare a poll" to-dos are listed at most (the profile to-do comes on top). */
export const SPEAKER_DASHBOARD_TODO_LIMIT = 5;

const count = () => z.number().int().min(0);

//* GET /api/speaker/dashboard/kpis: the KPI cards, in ONE request.

export const speakerKpisSchema = z.object({
  /** Scheduled sessions that are not over yet (one running now still counts). */
  upcomingSessions: count(),
  /** Sessions an organizer has not placed in time yet (status draft). */
  draftSessions: count(),
  /** Bookings that are still on across the speaker's sessions (a cancelled booking is not counted). */
  registrations: count(),
  /** Of those, made in the last 7 days. */
  registrationsThisWeek: count(),
});
export type SpeakerKpisDto = z.infer<typeof speakerKpisSchema>;

//* GET /api/speaker/dashboard/registrations-chart: bookings across the speaker's sessions, running
// total per day.

export const speakerRegistrationPointSchema = z.object({
  /** The day (IST, like the agenda) as yyyy-mm-dd. */
  date: z.iso.date(),
  /** Bookings still on up to the end of this day: a running total, never goes down. */
  total: count(),
});
export type SpeakerRegistrationPoint = z.infer<
  typeof speakerRegistrationPointSchema
>;

export const speakerRegistrationsChartSchema = z.object({
  /** The last 14 days, oldest first; a day with no bookings repeats the day before. */
  days: z.array(speakerRegistrationPointSchema),
});
export type SpeakerRegistrationsChartDto = z.infer<
  typeof speakerRegistrationsChartSchema
>;

//* GET /api/speaker/dashboard/todos: what the speaker still has to do. Worked out from real data
// (nothing is stored): a done item simply disappears, so only open ones are listed.

export const speakerTodoSchema = z.discriminatedUnion("kind", [
  /** The speaker profile has no bio or no photo yet. */
  z.object({ kind: z.literal("complete_profile") }),
  /** An upcoming session of theirs has no poll yet (not even a draft). */
  z.object({
    kind: z.literal("prepare_poll"),
    sessionId: z.uuid(),
    sessionTitle: z.string(),
    /** When the session starts: the date the poll is needed by. */
    startAt: z.iso.datetime(),
    /** IANA zone the session's time is shown in. */
    timezone: z.string(),
  }),
]);
export type SpeakerTodoDto = z.infer<typeof speakerTodoSchema>;

// `data` of the response.
export const speakerTodosResponseSchema = z.array(speakerTodoSchema);
