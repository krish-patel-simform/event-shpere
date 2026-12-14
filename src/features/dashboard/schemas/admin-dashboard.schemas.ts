import { z } from "zod";

//* The admin's dashboard is read with ONE small request per block (not one big request), so the
// page can send them together and each block shows as soon as its own answer arrives. Each block
// has its own route and its own schema here. One contract for the server (it parses what it
// sends) and the browser (it parses what it receives).

/** How many rows a dashboard list shows at most. "View all" opens the full page. */
export const ADMIN_DASHBOARD_LIST_LIMIT = 5;

//* GET /api/admin/dashboard/kpis: the KPI cards. ONE request for all of them: the server counts
// them together (Promise.all in the service), so the page pays for one round trip, not one per card.

/** The periods the period select offers, in days. */
export const ADMIN_DASHBOARD_PERIODS = [7, 30, 90] as const;
export const ADMIN_DASHBOARD_DEFAULT_PERIOD_DAYS = 30;

export const adminKpisQuerySchema = z.object({
  /**
   * "New users" and "Registrations" cover this many days back from now. A query string holds
   * text, so it is sent as "7", "30" or "90" and read as a number. Left out = 30.
   */
  periodDays: z.enum(["7", "30", "90"]).default("30").transform(Number),
});
export type AdminKpisQuery = z.infer<typeof adminKpisQuerySchema>;
/** What the browser sends: every field may be left out (the server defaults it). */
export type AdminKpisRequest = {
  periodDays?: (typeof ADMIN_DASHBOARD_PERIODS)[number];
};

const count = () => z.number().int().min(0);

export const adminKpisSchema = z.object({
  /** The period the two period figures below cover, in days. */
  periodDays: z.number().int().min(1),
  /** Every account, whatever its role or status. */
  totalUsers: count(),
  /** Accounts created in the period. */
  newUsers: count(),
  /** Organizers an admin has approved. */
  approvedOrganizers: count(),
  /** Applications waiting for a decision (the same rule as the approval queue). */
  pendingOrganizers: count(),
  /** Published events that are not over yet. */
  publishedEvents: count(),
  draftEvents: count(),
  /** Registrations made in the period that are still on (a cancelled one is not counted). */
  registrations: count(),
  /**
   * Change against the period before, in percent (11 = +11 %, rounded). null = nothing to
   * compare with (no registrations in the period before), so the card says so instead of "+0 %".
   */
  registrationsChangePct: z.number().int().nullable(),
  /** Accounts that are suspended right now. */
  suspendedUsers: count(),
});
export type AdminKpisDto = z.infer<typeof adminKpisSchema>;

//* GET /api/admin/dashboard/charts: the sign-ups chart and the two breakdowns. ONE request for the
// three, like the KPI cards: the server counts them together (Promise.all in the service). It is
// its own route (not part of the KPIs) so these heavier counts never hold the cards back.

/** How many weeks the sign-ups chart shows, this week included. */
export const ADMIN_DASHBOARD_SIGNUP_WEEKS = 8;

/** One bar of the sign-ups chart. */
export const weeklySignupsSchema = z.object({
  /** The Monday (UTC) the week starts on, as yyyy-mm-dd. */
  weekStart: z.iso.date(),
  /** Accounts created that week with the attendee role. */
  attendees: count(),
  /** Organizer applications received that week. */
  organizerApplications: count(),
});
export type WeeklySignups = z.infer<typeof weeklySignupsSchema>;

/**
 * Events by the status the admin sees. The database stores draft, published and cancelled;
 * "completed" is a published event whose end has passed (the same rule as the event list and the
 * "Published events" KPI), so the four add up to every event.
 */
export const eventsByStatusSchema = z.object({
  published: count(),
  draft: count(),
  completed: count(),
  cancelled: count(),
});
export type EventStatusCounts = z.infer<typeof eventsByStatusSchema>;
export type EventStatus = keyof EventStatusCounts;

/** Accounts by role. One role per account, so the four add up to every account. */
export const accountsByRoleSchema = z.object({
  user: count(),
  speaker: count(),
  organizer: count(),
  admin: count(),
});
export type RoleCounts = z.infer<typeof accountsByRoleSchema>;

export const adminChartsSchema = z.object({
  /** Oldest week first; a week with no sign-up is still there, with zeros. */
  weeklySignups: z.array(weeklySignupsSchema),
  eventsByStatus: eventsByStatusSchema,
  accountsByRole: accountsByRoleSchema,
});
export type AdminChartsDto = z.infer<typeof adminChartsSchema>;

//* GET /api/admin/dashboard/pending-organizers: the first few organizers waiting for a decision.

/**
 * One waiting organizer. The same fields as the approval queue's row (`PendingOrganizer` in the
 * organizer feature), so the queue component takes it as it is. Named columns only: never the
 * password hash or a token.
 */
export const pendingOrganizerSchema = z.object({
  /** organizer_profiles.id: what Approve and Reject send to /api/admin/organizers/[id]/... */
  id: z.uuid(),
  organizerFirstName: z.string(),
  organizerLastName: z.string(),
  email: z.email(),
  /** Approve stays disabled until the applicant has confirmed their email. */
  emailVerified: z.boolean(),
  organizationName: z.string(),
  organizationWebsite: z.string().nullable(),
  /** When the application came in (the queue is oldest first). */
  appliedAt: z.iso.datetime(),
});
export type PendingOrganizerDto = z.infer<typeof pendingOrganizerSchema>;

// `data` of the response; the meta is sent next to it.
export const adminPendingOrganizersResponseSchema = z.array(
  pendingOrganizerSchema,
);

/**
 * Same shape as the paging meta of the other lists. `total` is ALL the organizers waiting (what
 * "View all N" shows), while `data` holds at most ADMIN_DASHBOARD_LIST_LIMIT of them.
 */
export const adminPendingOrganizersMetaSchema = z.object({
  page: z.literal(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
});
export type AdminPendingOrganizersMeta = z.infer<
  typeof adminPendingOrganizersMetaSchema
>;

//* GET /api/admin/dashboard/upcoming-events: the next few live or upcoming events.

/**
 * "Upcoming" = live or still to come: not over yet and not cancelled, so only a draft or a
 * published event. A cancelled event is never listed, and neither is one that is over (a
 * published event whose end has passed is "completed"), however recent its start date.
 */
export const upcomingEventStatusSchema = z.enum(["draft", "published"]);

export const upcomingEventSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  status: upcomingEventStatusSchema,
  /** UTC ISO strings: the browser shows them in `timezone`. */
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** IANA zone the dates and times are shown in. */
  timezone: z.string(),
  /** null = no venue yet (a draft) or an online event. */
  venue: z.object({ name: z.string(), city: z.string() }).nullable(),
  /** Who runs the event: organizer_profiles.id and the organisation's name. */
  organizer: z.object({ id: z.uuid(), name: z.string() }),
  /** null = no limit. */
  capacity: z.number().int().min(1).nullable(),
  /** Registrations that are still on (a cancelled one is not counted). */
  registered: z.number().int().min(0),
});
export type UpcomingEventDto = z.infer<typeof upcomingEventSchema>;

// `data` of the response.
export const adminUpcomingEventsResponseSchema = z.array(upcomingEventSchema);
