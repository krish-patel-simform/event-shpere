import { z } from "zod";

//* The organizer's dashboard is read with one request per block, sent together by the page. Every
// number is about the signed-in organizer's OWN events: the server finds the organizer from the
// login (never from the URL or a query), so one organizer can never read another's figures.

/** How many events "My events" lists at most. "View all" opens the full list. */
export const ORGANIZER_DASHBOARD_EVENT_LIMIT = 5;

/** How many days the registrations chart shows, today included. */
export const ORGANIZER_DASHBOARD_CHART_DAYS = 14;

const count = () => z.number().int().min(0);

//* GET /api/organizer/dashboard/kpis: the KPI cards, in ONE request (the server counts them
// together with Promise.all).

export const organizerKpisSchema = z.object({
  /** Published and not over yet. */
  publishedEvents: count(),
  draftEvents: count(),
  /** Published and over. */
  completedEvents: count(),
  /** Registrations that are still on, across every event (a cancelled one is not counted). */
  registrations: count(),
  /** Of those, made in the last 7 days. */
  registrationsThisWeek: count(),
  /**
   * Seats taken across published events that are not over, in percent (68 = 68 %), counting only
   * events with a seat limit. null = no such event, so there is nothing to measure.
   */
  seatsFilledPct: z.number().int().min(0).max(100).nullable(),
});
export type OrganizerKpisDto = z.infer<typeof organizerKpisSchema>;

//* GET /api/organizer/dashboard/registrations-chart: registrations per day.

export const dailyRegistrationsSchema = z.object({
  /** The day (IST, like the agenda) as yyyy-mm-dd. */
  date: z.iso.date(),
  count: count(),
});
export type DailyRegistrations = z.infer<typeof dailyRegistrationsSchema>;

export const organizerRegistrationsChartSchema = z.object({
  /** The last 14 days, oldest first; a day with none is still there, with a zero. */
  days: z.array(dailyRegistrationsSchema),
  /**
   * Change against the 14 days before, in percent (18 = +18 %, rounded). null = nothing to
   * compare with (no registrations in the 14 days before).
   */
  changePct: z.number().int().nullable(),
});
export type OrganizerRegistrationsChartDto = z.infer<
  typeof organizerRegistrationsChartSchema
>;

//* GET /api/organizer/dashboard/top-events: "My events", the events with the most registrations.

/** The status the organizer sees ("completed" is a published event that is over). */
export const organizerEventStatusSchema = z.enum([
  "draft",
  "published",
  "completed",
  "cancelled",
]);
export type OrganizerEventStatus = z.infer<typeof organizerEventStatusSchema>;

export const organizerTopEventSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  status: organizerEventStatusSchema,
  /** UTC ISO strings: the browser shows them in `timezone`. */
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** IANA zone the dates are shown in. */
  timezone: z.string(),
  /** null = no venue yet (a draft) or an online event. */
  city: z.string().nullable(),
  /** Cents: 150000 = $1,500. 0 = free. */
  ticketPrice: count(),
  currency: z.string().length(3),
  /** null = no limit. */
  capacity: z.number().int().min(1).nullable(),
  /** Registrations that are still on. The list is ordered by this, most first. */
  registered: count(),
  /** Sessions of the event, whatever their status. */
  sessionCount: count(),
});
export type OrganizerTopEventDto = z.infer<typeof organizerTopEventSchema>;

// `data` of the response.
export const organizerTopEventsResponseSchema = z.array(
  organizerTopEventSchema,
);
