import { z } from "zod";
import { fromDateKey } from "@/src/core/format/date-key";
import { sessionModeEnum, sessionTypeEnum } from "../../../db/schemas";

// The agenda API's contract: what each route accepts and answers. The server validates every
// request with these, and the client parses every response with them (never trust a response).

/** The most sessions a reorder may carry: a clash of this many is already beyond any real day. */
export const MAX_REORDER_SESSIONS = 20;

/** The most sessions "my plannable sessions" answers: a month of the person's events fits. */
export const MAX_PLANNABLE_SESSIONS = 500;

/** The longest search text: nobody types a longer title, and it bounds the query. */
export const MAX_SEARCH_LENGTH = 100;

// A calendar day written "2026-12-09", a real one ("2026-02-31" is refused). It is an IST day:
// the agenda screens show IST times.
export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must look like 2026-12-09")
  .refine((value) => fromDateKey(value) !== null, "Date is not a real day");

// A uuid, not just a string: a malformed id would otherwise reach Postgres and become a 500.
export const agendaSessionParam = z.object({
  sessionId: z.uuid("Session id must be a valid id"),
});

//* GET /api/me/agenda[?date=2026-12-09]: the signed-in user's agenda across all events: one IST
// day with `date`, the whole agenda without it (My agenda reads it once and works out the days,
// the totals and the export from it).
export const agendaDateQuery = z.object({ date: dateKeySchema.optional() });
export type AgendaDateQuery = z.infer<typeof agendaDateQuery>;

//* POST /api/me/agenda: add one session. Only the session id: the user is the session's (from the
// login), the position starts empty, and the event comes from the session.
export const addToAgendaBody = z
  .object({ sessionId: z.uuid("Session id must be a valid id") })
  .strict();
export type AddToAgendaBody = z.infer<typeof addToAgendaBody>;

//* PUT /api/me/agenda/order: the sessions of ONE clash group (overlapping sessions) in the order
// the person wants, first choice first. Ids only: the server assigns the positions, so a client
// can never send a position number.
export const reorderAgendaBody = z
  .object({
    sessionIds: z
      .array(z.uuid("Session id must be a valid id"))
      .min(2, "A clash has at least two sessions")
      .max(MAX_REORDER_SESSIONS),
  })
  .strict()
  .refine((body) => new Set(body.sessionIds).size === body.sessionIds.length, {
    message: "A session can only be listed once",
    path: ["sessionIds"],
  });
export type ReorderAgendaBody = z.infer<typeof reorderAgendaBody>;

//* GET /api/me/sessions: the sessions the person can still plan: events they are registered for
// that have not ended, sessions that are not over, from today to one month ahead (IST days).
// - no query: all of them;
// - `date`: the sessions starting on that day (it must be inside the window, else 400);
// - `q`: search in title, speaker and hall, ignoring the date.
export const plannableSessionsQuery = z
  .object({
    date: dateKeySchema.optional(),
    q: z.string().trim().min(1).max(MAX_SEARCH_LENGTH).optional(),
  })
  .refine((query) => query.date === undefined || query.q === undefined, {
    message: "Use either a date or a search text, not both",
    path: ["q"],
  });
export type PlannableSessionsQuery = z.infer<typeof plannableSessionsQuery>;

// A session as the agenda shows it. `seat` is the person's own seat, apart from the agenda:
// none (no seat needed), open (a seat is needed and not booked), booked, full.
export const seatStateSchema = z.enum(["none", "open", "booked", "full"]);
export type SeatStateDto = z.infer<typeof seatStateSchema>;

export const agendaSessionSchema = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  eventSlug: z.string().min(1),
  eventTitle: z.string().min(1),
  title: z.string().min(1),
  // Taken from the table's enums, so a value added later is accepted for free.
  type: z.enum(sessionTypeEnum.enumValues),
  mode: z.enum(sessionModeEnum.enumValues),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  // The hall's name; null for an online session.
  hall: z.string().nullable(),
  speakers: z.array(z.string()),
  seat: seatStateSchema,
  // Seats of the hall, shown when the session is full; null when there is no limit.
  capacity: z.number().int().positive().nullable(),
  // The organizer cancelled the session or its event. It stays visible but never counts.
  cancelled: z.boolean(),
  // The person holds a ticket for the event: only then can a seat be booked.
  eventRegistered: z.boolean(),
  // The event is over: its part of the agenda is read only.
  eventEnded: z.boolean(),
});
export type AgendaSessionDto = z.infer<typeof agendaSessionSchema>;

// One row of the agenda. `position` ranks a clash group (1 = first choice); null until the
// person reorders that group.
export const agendaItemSchema = agendaSessionSchema.extend({
  position: z.number().int().positive().nullable(),
  addedAt: z.iso.datetime(),
});
export type AgendaItemDto = z.infer<typeof agendaItemSchema>;
export const agendaItemListSchema = z.array(agendaItemSchema);

// A session of "my plannable sessions", with whether it is already in the agenda.
export const plannableSessionSchema = agendaSessionSchema.extend({
  inAgenda: z.boolean(),
});
export type PlannableSessionDto = z.infer<typeof plannableSessionSchema>;
export const plannableSessionListSchema = z.array(plannableSessionSchema);
