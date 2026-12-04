import { z } from "zod";
import {
  eventStatusEnum,
  sessionModeEnum,
  sessionSpeakerRoleEnum,
  sessionStatusEnum,
  sessionTypeEnum,
} from "../../../db/schemas";

//* GET /api/me/speaker-sessions: the sessions the signed-in speaker presents, across events: the
// list behind "My sessions". It follows that page's controls: a status tab, a search box, an Event
// select, a Format select, a sort and paging. The answer is one flat page of sessions (a table, not
// groups), plus the numbers the page needs around it: how many each tab holds and which events
// the Event select offers.

/**
 * The tab. `scheduled` = confirmed and still to come (or running) · `past` = scheduled and already
 * over · `draft` / `cancelled` = that status · `all` = everything. A finished session is only in
 * `past` (and `all`), never in `scheduled`.
 */
export const mySessionStatuses = [
  "all",
  "scheduled",
  "draft",
  "cancelled",
  "past",
] as const;
export type MySessionStatus = (typeof mySessionStatuses)[number];

/** `date` = upcoming soonest first, then not yet scheduled, then past latest first · `registrations` = most booked first. */
export const mySessionSorts = ["date", "registrations"] as const;
export type MySessionSort = (typeof mySessionSorts)[number];

export const listMySessionsQuerySchema = z.object({
  status: z.enum(mySessionStatuses).default("all"),
  /** Matches the session title (contains, ignoring case). */
  search: z.string().trim().max(100).optional(),
  /** Only the sessions of this event. */
  eventId: z.uuid("Event id must be a valid id").optional(),
  /** Only this format (talk, workshop, panel, keynote). */
  type: z.enum(sessionTypeEnum.enumValues).optional(),
  sort: z.enum(mySessionSorts).default("date"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type ListMySessionsQuery = z.infer<typeof listMySessionsQuerySchema>;
/** What the browser sends: every field may be left out (the server defaults them). */
export type ListMySessionsRequest = z.input<typeof listMySessionsQuerySchema>;

export const mySessionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  type: z.enum(sessionTypeEnum.enumValues),
  mode: z.enum(sessionModeEnum.enumValues),
  status: z.enum(sessionStatusEnum.enumValues),
  /** Both null until an organizer places the session in time. */
  startAt: z.iso.datetime().nullable(),
  endAt: z.iso.datetime().nullable(),
  /** Last edit: the list shows it for a draft. */
  updatedAt: z.iso.datetime(),
  /** Cents on top of the event ticket; 0 = included. */
  price: z.number().int().min(0),
  /** Null for an online session (no hall). */
  hallName: z.string().nullable(),
  /** Seats booked or held by someone paying; `capacity` is the hall's, null with no hall. */
  registrations: z.object({
    registered: z.number().int().min(0),
    capacity: z.number().int().min(0).nullable(),
  }),
  event: z.object({
    id: z.uuid(),
    slug: z.string(),
    title: z.string(),
    /** IANA zone the session's times are shown in. */
    timezone: z.string(),
    /** A poll can be opened only while the event is published. */
    status: z.enum(eventStatusEnum.enumValues),
  }),
});
export type MySessionDto = z.infer<typeof mySessionSchema>;

// `data` of the response; the paging `meta` is sent next to it.
export const mySessionsResponseSchema = z.array(mySessionSchema);

/** How many sessions each tab holds, whatever the search, event and format. */
export const mySessionTabCountsSchema = z.object({
  all: z.number().int().min(0),
  scheduled: z.number().int().min(0),
  draft: z.number().int().min(0),
  cancelled: z.number().int().min(0),
  past: z.number().int().min(0),
});
export type MySessionTabCounts = z.infer<typeof mySessionTabCountsSchema>;

/** The usual paging meta (`total` = sessions matching every filter) plus the tab counts and the events to offer. */
export const mySessionsMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  counts: mySessionTabCountsSchema,
  /** Every event the speaker has a session in (not only this page's), by title. */
  events: z.array(z.object({ id: z.uuid(), title: z.string() })),
});
export type MySessionsMeta = z.infer<typeof mySessionsMetaSchema>;

//* GET /api/me/speaker-sessions/[sessionId]: one of the speaker's own sessions, for its page. A
// session that is not theirs is a 404 (never a 403), so its existence is not revealed.

export const mySessionParams = z.object({
  sessionId: z.uuid("Session id must be a valid id"),
});

export const mySessionSpeakerSchema = z.object({
  name: z.string(),
  role: z.enum(sessionSpeakerRoleEnum.enumValues),
  /** True for the signed-in speaker themself: the others are the "co-speakers". */
  isYou: z.boolean(),
});
export type MySessionSpeaker = z.infer<typeof mySessionSpeakerSchema>;

/** New registrations on one calendar day (in the event's zone), "2026-12-04". */
export const registrationDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  count: z.number().int().min(0),
});
export type RegistrationDay = z.infer<typeof registrationDaySchema>;

export const mySessionDetailSchema = mySessionSchema.extend({
  /** The join link of an online or hybrid session: the speaker needs it, attendees see it after booking. */
  onlineUrl: z.string().nullable(),
  /** Everyone presenting, in the order the organizer set (the signed-in speaker included). */
  speakers: z.array(mySessionSpeakerSchema),
  /** People checked in, once the session is over; null while it is still to come (or not scheduled). */
  attended: z.number().int().min(0).nullable(),
  /** New registrations per day, the last 7 days, oldest first; empty unless the session is scheduled. */
  registrationTrend: z.array(registrationDaySchema),
});
export type MySessionDetailDto = z.infer<typeof mySessionDetailSchema>;
