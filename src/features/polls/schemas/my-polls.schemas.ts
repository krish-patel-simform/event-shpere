import { z } from "zod";
import { pollDtoSchema } from "./poll.schemas";

//* GET /api/me/polls?status=open|closed&order=newest|oldest&page=1&pageSize=5: the polls of the
// sessions the signed-in person booked a seat in, grouped event → sessions → polls. A page holds
// whole EVENTS (a group is never cut in half), each with every session that has a poll in the
// chosen status and every such poll. Drafts are never listed here: an attendee does not see them.

/** `open` = live now (the default) · `closed` = finished polls. */
export const myPollStatuses = ["open", "closed"] as const;
export type MyPollStatus = (typeof myPollStatuses)[number];

/** `newest` = the most recently opened first (the default) · `oldest` = the other way round. */
export const myPollOrders = ["newest", "oldest"] as const;
export type MyPollOrder = (typeof myPollOrders)[number];

export const listMyPollsQuerySchema = z.object({
  status: z.enum(myPollStatuses).default("open"),
  order: z.enum(myPollOrders).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  /** Events per page (each with all its sessions and polls in the status), not polls. */
  pageSize: z.coerce.number().int().min(1).max(20).default(5),
});
export type ListMyPollsQuery = z.infer<typeof listMyPollsQuerySchema>;
/** What the browser sends: every field may be left out (the server defaults them). */
export type ListMyPollsRequest = z.input<typeof listMyPollsQuerySchema>;

/** The event around a poll, as the attendee's screens show it. */
export const pollEventInfoSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** IANA zone the times are shown in. */
  timezone: z.string(),
  venue: z.object({ name: z.string(), city: z.string() }).nullable(),
});
export type PollEventInfo = z.infer<typeof pollEventInfoSchema>;

/** The session around a poll, as the attendee's screens show it. */
export const pollSessionInfoSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Null only for a session that was never placed in time. */
  startAt: z.iso.datetime().nullable(),
  endAt: z.iso.datetime().nullable(),
  /** Null for an online session (no hall). */
  hallName: z.string().nullable(),
  /** The speakers' names, in the order the organizer set. */
  speakers: z.array(z.string()),
  /** People with a booked seat: "how many of the room voted" is measured against this. */
  roomSize: z.number().int().min(0),
});
export type PollSessionInfo = z.infer<typeof pollSessionInfoSchema>;

export const myPollSessionSchema = pollSessionInfoSchema.extend({
  /** The session's polls in the requested status, ordered by `order`; the person's own answers included. */
  polls: z.array(pollDtoSchema).min(1),
});
export type MyPollSessionDto = z.infer<typeof myPollSessionSchema>;

export const myPollEventGroupSchema = z.object({
  event: pollEventInfoSchema,
  /** Only the sessions with a poll in the status, ordered by their newest (or oldest) poll. */
  sessions: z.array(myPollSessionSchema).min(1),
});
export type MyPollEventGroupDto = z.infer<typeof myPollEventGroupSchema>;

//* GET /api/polls/[pollId]: one poll with the event and the session around it, for the poll's own
// page. The poll part is the same PollDto every other route answers; the vote routes answer
// just that part, which the page lays over what it already has.

export const pollDetailDtoSchema = pollDtoSchema.extend({
  event: pollEventInfoSchema,
  session: pollSessionInfoSchema,
});
export type PollDetailDto = z.infer<typeof pollDetailDtoSchema>;

// `data` of the response; the paging `meta` is sent next to it.
export const myPollsResponseSchema = z.array(myPollEventGroupSchema);

/** The usual paging meta (`total` = events) plus how many sessions and polls the status has in all. */
export const myPollsMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  totalSessions: z.number().int().min(0),
  totalPolls: z.number().int().min(0),
});
export type MyPollsMeta = z.infer<typeof myPollsMetaSchema>;
