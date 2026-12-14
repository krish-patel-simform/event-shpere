import { z } from "zod";
import { sessionModeEnum, sessionTypeEnum } from "../../../db/schemas";
import {
  mySessionSchema,
  mySessionStatuses,
  mySessionTabCountsSchema,
} from "./my-sessions.schemas";

//* GET /api/admin/sessions: every session of every event, for the admin's "Manage sessions". It is
// read-only: the admin looks here and opens a session's own page to see more. It follows that
// page's controls: a status tab, a search box, the Event, Organizer, Format and Type selects and
// paging. The answer is one flat page of sessions, plus how many each tab holds.

export const listAdminSessionsQuerySchema = z.object({
  /** The tab: the same meaning as on "My sessions" (`scheduled` = still to come, `past` = over). */
  status: z.enum(mySessionStatuses).default("all"),
  /** Matches the session title (contains, ignoring case). */
  search: z.string().trim().max(100).optional(),
  /** Only the sessions of this event. */
  eventId: z.uuid("Event id must be a valid id").optional(),
  /** Only the sessions of this organizer (organizer_profiles.id). */
  organizerId: z.uuid("Organizer id must be a valid id").optional(),
  /** Only this format (in person, online, hybrid). */
  mode: z.enum(sessionModeEnum.enumValues).optional(),
  /** Only this type (talk, workshop, panel, keynote). */
  type: z.enum(sessionTypeEnum.enumValues).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type ListAdminSessionsQuery = z.infer<
  typeof listAdminSessionsQuerySchema
>;
/** What the browser sends: every field may be left out (the server defaults them). */
export type ListAdminSessionsRequest = z.input<
  typeof listAdminSessionsQuerySchema
>;

/** One row: the same facts as a speaker's row, plus who organizes the event. */
export const adminSessionSchema = mySessionSchema.extend({
  organizer: z.object({
    /** organizer_profiles.id: what the Organizer select filters by. */
    id: z.uuid(),
    name: z.string(),
  }),
});
export type AdminSessionDto = z.infer<typeof adminSessionSchema>;

// `data` of the response; the paging `meta` is sent next to it.
export const adminSessionsResponseSchema = z.array(adminSessionSchema);

/**
 * The usual paging meta (`total` = sessions matching every filter) plus the tab counts. The
 * choices of the Event and Organizer selects are NOT here: the page gets them from the events and
 * organizers APIs, in parallel with this list.
 */
export const adminSessionsMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  /** How many sessions each tab holds, whatever the search and the selects. */
  counts: mySessionTabCountsSchema,
});
export type AdminSessionsMeta = z.infer<typeof adminSessionsMetaSchema>;
