import { z } from "zod";

//* GET /api/polls/overview: the polls overview of a person who MANAGES polls, for the "Polls" pages
// of the organizer, the admin and the speaker. One route for the three: which sessions it lists
// comes from the caller's permission (never from the URL), the same ladder the poll service uses to
// let someone manage a session's polls:
//   POLL_MANAGE_ALL      every session
//   POLL_MANAGE_EVENT    the sessions of the events of the caller's own (verified) organizer profile
//   POLL_MANAGE_ASSIGNED the sessions the caller presents
// It lists what a poll can run in: SCHEDULED sessions of PUBLISHED events. It only reads: creating,
// editing, opening, closing and deleting a poll are done on the session's own Polls tab.
// The answer is a page of EVENTS (a card is never cut in half), each with its sessions and, for each
// session, how many polls it has and what they collected. Only numbers: the polls themselves, their
// options and results are on the session's Polls tab.

/** Where an event or a session stands in time: the badge on a card and a row. */
export const overviewStatuses = ["live", "upcoming", "ended"] as const;
export type OverviewStatus = (typeof overviewStatuses)[number];

/**
 * The tab. `live` = a session running now · `upcoming` = a session still to start (both by the
 * session's time) · `closed` = a session that has at least one CLOSED poll (by the poll's status:
 * closed by hand, or its planned closing time came) · `all` = every session. The tabs overlap: a
 * running session whose first poll is closed is under both Live now and Closed.
 */
export const overviewStatusFilters = [
  "all",
  "live",
  "upcoming",
  "closed",
] as const;
export type OverviewStatusFilter = (typeof overviewStatusFilters)[number];

export const listPollOverviewQuerySchema = z.object({
  /** Only the sessions in this tab (an event left with none is not listed). */
  status: z.enum(overviewStatusFilters).default("all"),
  /** Only this event. */
  eventId: z.uuid("Event id must be a valid id").optional(),
  /** Only the events of this organizer (organizer_profiles.id). Honoured for an admin only. */
  organizerId: z.uuid("Organizer id must be a valid id").optional(),
  /**
   * Only the sessions that have at least one poll (a session with none is left out, and so is an
   * event left with no session). Sent as the text "true" / "false": z.coerce.boolean() would turn
   * "false" into true. It narrows what is listed, the counts, the figures and the Event choices
   * alike, so they always agree with the list.
   */
  withPolls: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  /** Events per page (each with all its sessions in the status), not sessions. */
  pageSize: z.coerce.number().int().min(1).max(20).default(5),
});
export type ListPollOverviewQuery = z.infer<typeof listPollOverviewQuerySchema>;
/** What the browser sends: every field may be left out (the server defaults them). */
export type ListPollOverviewRequest = z.input<
  typeof listPollOverviewQuerySchema
>;

export const overviewPollCountsSchema = z.object({
  open: z.number().int().min(0),
  closed: z.number().int().min(0),
  draft: z.number().int().min(0),
});

/** The one poll a session has open right now (the most recently opened), for the "Live now" strip. */
export const overviewOpenPollSchema = z.object({
  id: z.uuid(),
  question: z.string(),
  /** People who answered it. */
  votes: z.number().int().min(0),
  openedAt: z.iso.datetime(),
});

export const overviewSessionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(overviewStatuses),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** Null for an online session (no hall). */
  hallName: z.string().nullable(),
  /** The speakers' names, in the order the organizer set. */
  speakers: z.array(z.string()),
  polls: overviewPollCountsSchema,
  /** Answers collected over all its polls (one per person per poll). */
  votes: z.number().int().min(0),
  /** Percent (0 to 100) of the people with a seat who voted in any poll; null with no votes or no seats. */
  reach: z.number().int().min(0).max(100).nullable(),
  /** People with a standing seat in the session. */
  roomSize: z.number().int().min(0),
  openPoll: overviewOpenPollSchema.nullable(),
});
export type OverviewSessionDto = z.infer<typeof overviewSessionSchema>;

export const overviewEventSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(overviewStatuses),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  /** IANA zone the times are shown in. */
  timezone: z.string(),
  /** Null for an online event. */
  venue: z.object({ name: z.string(), city: z.string() }).nullable(),
  organizer: z.object({ id: z.uuid(), name: z.string() }),
  sessions: z.array(overviewSessionSchema),
});
export type OverviewEventDto = z.infer<typeof overviewEventSchema>;

// `data` of the response; the paging `meta` is sent next to it.
export const pollOverviewResponseSchema = z.array(overviewEventSchema);

/** How many sessions each tab holds, whatever the tab chosen. The tabs overlap, so they do not add up to `all`. */
export const overviewTabCountsSchema = z.object({
  all: z.number().int().min(0),
  live: z.number().int().min(0),
  upcoming: z.number().int().min(0),
  closed: z.number().int().min(0),
});
export type OverviewTabCounts = z.infer<typeof overviewTabCountsSchema>;

/**
 * The figures of the cards at the top, over EVERY session in reach (not only this page's events),
 * whatever the status tab: a page of events could not add them up.
 */
export const overviewTotalsSchema = z.object({
  events: z.number().int().min(0),
  eventsUsingPolls: z.number().int().min(0),
  eventsWithOpenPoll: z.number().int().min(0),
  organizers: z.number().int().min(0),
  sessions: z.number().int().min(0),
  sessionsWithPolls: z.number().int().min(0),
  sessionsWithOpenPoll: z.number().int().min(0),
  liveSessions: z.number().int().min(0),
  polls: z.number().int().min(0),
  openPolls: z.number().int().min(0),
  votes: z.number().int().min(0),
  /** Average reach of the sessions that have one, rounded; null when none has. */
  averageReach: z.number().int().min(0).max(100).nullable(),
});
export type OverviewTotalsDto = z.infer<typeof overviewTotalsSchema>;

/** The paging meta (`total` = events matching the filters) plus the tab counts, the totals and the Event select's choices. */
export const pollOverviewMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  counts: overviewTabCountsSchema,
  totals: overviewTotalsSchema,
  /** Every event in reach that has a session a poll can run in (not only this page's), by title. */
  events: z.array(z.object({ id: z.uuid(), title: z.string() })),
});
export type PollOverviewMeta = z.infer<typeof pollOverviewMetaSchema>;
