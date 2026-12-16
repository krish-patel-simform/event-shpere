import { z } from "zod";
import { dateKeySchema } from "../../../core/format/date-key-schema";

//* The organizer's analytics widgets (spec Module 9): ticket sales (line), event attendance (bar)
// and poll participation (pie), all for ONE date range chosen by the organizer (DASH-6). Every
// number is about the signed-in organizer's OWN events: the server finds the organizer from the
// login, never from the URL or the query, so one organizer can never read another's figures.
// Days are IST days ("2026-12-09"), like the agenda.

/** The range the widgets show when the organizer has not chosen one: the last 30 days, today included. */
export const ANALYTICS_DEFAULT_RANGE_DAYS = 30;

/** The longest range one request may ask for, in days (it bounds the work and the chart size). */
export const ANALYTICS_MAX_RANGE_DAYS = 366;

/** How many events the attendance chart shows (the most recent ones that have started). */
export const ANALYTICS_ATTENDANCE_EVENT_LIMIT = 8;

/** How many polls get their own slice of the pie; the rest are added up as "Other polls". */
export const ANALYTICS_POLL_SLICE_LIMIT = 5;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / DAY_MS;

/**
 * ?from=2026-12-01&to=2026-12-14 (both IST days, both included). Both or neither: neither means
 * the default range. `from` may not be after `to`, and the range may not be longer than
 * ANALYTICS_MAX_RANGE_DAYS.
 */
export const analyticsRangeQuerySchema = z
  .object({
    from: dateKeySchema.optional(),
    to: dateKeySchema.optional(),
  })
  .refine((range) => (range.from === undefined) === (range.to === undefined), {
    message: "Choose both a first and a last day",
    path: ["from"],
  })
  .refine(
    (range) =>
      range.from === undefined ||
      range.to === undefined ||
      range.from <= range.to,
    { message: "The first day must not be after the last day", path: ["from"] },
  )
  .refine(
    (range) =>
      range.from === undefined ||
      range.to === undefined ||
      dayNumber(range.to) - dayNumber(range.from) + 1 <=
        ANALYTICS_MAX_RANGE_DAYS,
    {
      message: `The range can be at most ${ANALYTICS_MAX_RANGE_DAYS} days`,
      path: ["to"],
    },
  );
export type AnalyticsRangeQuery = z.infer<typeof analyticsRangeQuerySchema>;
/** What the browser sends: leave both out for the default range. */
export type AnalyticsRangeRequest = { from?: string; to?: string };

const count = () => z.number().int().min(0);

/** The range the answer is about, resolved by the server (the default when none was sent). */
const resolvedRange = {
  from: dateKeySchema,
  to: dateKeySchema,
};

//* GET /api/organizer/dashboard/ticket-sales

export const ticketSalesDaySchema = z.object({
  /** The day (IST) the payment was confirmed, as yyyy-mm-dd. */
  date: dateKeySchema,
  /** What the buyers paid for the tickets that day, in cents, platform fee not included. */
  amountCents: count(),
  /** How many tickets were paid for that day. */
  tickets: count(),
});
export type TicketSalesDay = z.infer<typeof ticketSalesDaySchema>;

export const ticketSalesSchema = z.object({
  ...resolvedRange,
  /** Every day of the range, oldest first; a day with no sale is still there, with zeros. */
  days: z.array(ticketSalesDaySchema),
  totalCents: count(),
  totalTickets: count(),
});
export type TicketSalesDto = z.infer<typeof ticketSalesSchema>;

//* GET /api/organizer/dashboard/attendance

export const eventAttendanceSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Registrations that are still on (a cancelled one is not counted). */
  registered: count(),
  /** Of those, the people checked in at least once. Never more than `registered`. */
  attended: count(),
});
export type EventAttendance = z.infer<typeof eventAttendanceSchema>;

export const attendanceSchema = z.object({
  ...resolvedRange,
  /** Events that started in the range, oldest first. */
  events: z.array(eventAttendanceSchema),
});
export type AttendanceDto = z.infer<typeof attendanceSchema>;

//* GET /api/organizer/dashboard/poll-participation

export const pollSliceSchema = z.object({
  /** The poll's question, or "Other polls" for the polls added up together. */
  label: z.string(),
  /** People who voted in it. */
  voters: count(),
});
export type PollSlice = z.infer<typeof pollSliceSchema>;

export const pollParticipationSchema = z.object({
  ...resolvedRange,
  /** The polls with the most voters, then "Other polls" when there are more. */
  slices: z.array(pollSliceSchema),
  /** All the slices added up: a person who voted in two polls counts twice. */
  totalParticipations: count(),
});
export type PollParticipationDto = z.infer<typeof pollParticipationSchema>;
