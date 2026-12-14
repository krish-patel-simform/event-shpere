import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventsTable,
  hallsTable,
  organizerProfilesTable,
  pollsTable,
  pollVotesTable,
  sessionRegistrationsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
  usersTable,
  venuesTable,
} from "../../../db/schemas";
import type {
  OverviewStatusFilter,
  OverviewTabCounts,
  OverviewTotalsDto,
} from "../schemas/polls-overview.schemas";

/**
 * Whose sessions the overview lists. The service decides it from the caller's permission; the
 * repository only turns it into SQL, so a scope can never be widened by anything in the request.
 */
export type OverviewScope =
  | { kind: "all" }
  /** events.organizer_id: an organizer PROFILE id, not a user id. */
  | { kind: "organizer"; organizerId: string }
  /** users.id of a speaker: the sessions linked to their speaker profile. */
  | { kind: "speaker"; userId: string };

export type OverviewOpenPollRow = {
  id: string;
  question: string;
  /** Different people who answered it. */
  votes: number;
  openedAt: Date;
};

export type OverviewSessionRow = {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  hallName: string | null;
  speakers: string[];
  open: number;
  closed: number;
  draft: number;
  /** Answers over all its polls: one per person per poll. */
  votes: number;
  /** Different people who voted in any of its polls. */
  voters: number;
  /** People with a standing seat. */
  roomSize: number;
  openPoll: OverviewOpenPollRow | null;
};

export type OverviewEventRow = {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  venueName: string | null;
  venueCity: string | null;
  organizerId: string;
  organizerName: string;
  sessions: OverviewSessionRow[];
};

/**
 * A poll that takes votes at `at`: open, and its planned closing time (if any) has not come.
 * The overview works this out in SQL instead of closing the due polls first, so reading it
 * writes nothing (a GET must be safe). The `closed_at <= at` rows are closed by the poll
 * service's own paths.
 */
const isOpenAt = (at: Date) =>
  and(
    eq(pollsTable.status, "open"),
    or(isNull(pollsTable.closedAt), gt(pollsTable.closedAt, at)),
  );
/** Closed by hand, or still marked open although its planned closing time has come. */
const isClosedAt = (at: Date) =>
  or(
    eq(pollsTable.status, "closed"),
    and(eq(pollsTable.status, "open"), lte(pollsTable.closedAt, at)),
  );

/**
 * The numbers per session, as grouped scans joined to the sessions. Each scan is limited to the
 * sessions in reach (`reach` is the same condition the list uses), so the cost follows what the
 * caller may see, not the size of the polls, votes and registrations tables.
 */
function buildAggregates(at: Date, reach: SQL | undefined) {
  // The ids of the sessions in reach, as a subquery each scan filters by.
  const sessionIdsInReach = () =>
    db
      .select({ id: sessionsTable.id })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .where(reach);

  const pollAgg = db
    .select({
      sessionId: pollsTable.sessionId,
      openPolls: sql<number>`(count(*) filter (where ${isOpenAt(at)}))::int`.as(
        "open_polls",
      ),
      closedPolls:
        sql<number>`(count(*) filter (where ${isClosedAt(at)}))::int`.as(
          "closed_polls",
        ),
      draftPolls:
        sql<number>`(count(*) filter (where ${pollsTable.status} = 'draft'))::int`.as(
          "draft_polls",
        ),
    })
    .from(pollsTable)
    .where(inArray(pollsTable.sessionId, sessionIdsInReach()))
    .groupBy(pollsTable.sessionId)
    .as("poll_agg");

  const voteAgg = db
    .select({
      sessionId: pollsTable.sessionId,
      // One per person per poll (a multiple-choice voter has several rows in one poll).
      votes:
        sql<number>`count(distinct (${pollVotesTable.pollId}, ${pollVotesTable.userId}))::int`.as(
          "vote_count",
        ),
      voters: sql<number>`count(distinct ${pollVotesTable.userId})::int`.as(
        "voter_count",
      ),
    })
    .from(pollVotesTable)
    .innerJoin(pollsTable, eq(pollsTable.id, pollVotesTable.pollId))
    .where(inArray(pollsTable.sessionId, sessionIdsInReach()))
    .groupBy(pollsTable.sessionId)
    .as("vote_agg");

  const seatAgg = db
    .select({
      sessionId: sessionRegistrationsTable.sessionId,
      seats: sql<number>`count(*)::int`.as("seat_count"),
    })
    .from(sessionRegistrationsTable)
    .where(
      and(
        eq(sessionRegistrationsTable.status, "registered"),
        inArray(sessionRegistrationsTable.sessionId, sessionIdsInReach()),
      ),
    )
    .groupBy(sessionRegistrationsTable.sessionId)
    .as("seat_agg");

  // A session with no poll (or no vote, or no seat) has no row in an aggregate: it counts as zero.
  const openN = sql`coalesce(${pollAgg.openPolls}, 0)`;
  const closedN = sql`coalesce(${pollAgg.closedPolls}, 0)`;
  const draftN = sql`coalesce(${pollAgg.draftPolls}, 0)`;
  return {
    pollAgg,
    voteAgg,
    seatAgg,
    openN,
    closedN,
    draftN,
    pollsN: sql`(${openN} + ${closedN} + ${draftN})`,
    votesN: sql`coalesce(${voteAgg.votes}, 0)`,
    votersN: sql`coalesce(${voteAgg.voters}, 0)`,
    seatsN: sql`coalesce(${seatAgg.seats}, 0)`,
  };
}

/** The session is running at `at`. The moment is a parameter, so the service and the SQL agree on it. */
const liveAt = (at: Date) =>
  and(lte(sessionsTable.startAt, at), gt(sessionsTable.endAt, at));
const upcomingAt = (at: Date) => gt(sessionsTable.startAt, at);
/**
 * The session has at least one CLOSED poll: closed by hand, or its planned closing time came.
 * This is about the poll, not the session's time: a running session can have a closed poll.
 */
const hasClosedPoll = (at: Date) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(pollsTable)
      .where(and(eq(pollsTable.sessionId, sessionsTable.id), isClosedAt(at))),
  );

function statusCondition(
  status: OverviewStatusFilter,
  at: Date,
): SQL | undefined {
  switch (status) {
    case "all":
      return undefined;
    case "live":
      return liveAt(at);
    case "upcoming":
      return upcomingAt(at);
    case "closed":
      return hasClosedPoll(at);
  }
}

function scopeCondition(scope: OverviewScope): SQL | undefined {
  switch (scope.kind) {
    case "all":
      return undefined;
    case "organizer":
      return eq(eventsTable.organizerId, scope.organizerId);
    case "speaker":
      return exists(
        db
          .select({ one: sql`1` })
          .from(sessionSpeakersTable)
          .innerJoin(
            speakersProfilesTable,
            eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
          )
          .where(
            and(
              eq(sessionSpeakersTable.sessionId, sessionsTable.id),
              eq(speakersProfilesTable.userId, scope.userId),
            ),
          ),
      );
  }
}

/**
 * The sessions in reach: a poll can only run in a SCHEDULED session of a PUBLISHED event, and only
 * inside the scope. Needs the events table joined to the sessions.
 */
function inReach(
  scope: OverviewScope,
  filters: { eventId?: string; organizerId?: string; withPolls?: boolean },
): SQL | undefined {
  return and(
    eq(sessionsTable.status, "scheduled"),
    eq(eventsTable.status, "published"),
    // A scheduled session always has times (a check constraint); this tells TypeScript and SQL so.
    isNotNull(sessionsTable.startAt),
    isNotNull(sessionsTable.endAt),
    scopeCondition(scope),
    filters.eventId ? eq(sessionsTable.eventId, filters.eventId) : undefined,
    filters.organizerId
      ? eq(eventsTable.organizerId, filters.organizerId)
      : undefined,
    // Only a session that has a poll of any status (a draft counts: the manager made it).
    filters.withPolls
      ? exists(
          db
            .select({ one: sql`1` })
            .from(pollsTable)
            .where(eq(pollsTable.sessionId, sessionsTable.id)),
        )
      : undefined,
  );
}

export const pollOverviewRepository = {
  /**
   * One page of EVENTS (with every session of theirs in the chosen status), plus the numbers
   * around the list: sessions per status tab, the figures of the top cards and the events for the
   * Event select. Live events come first, then upcoming ones (soonest first), then ended ones
   * (latest first); the event id breaks ties, so paging never repeats or skips an event.
   *
   * Two rounds, each run together with Promise.all: the page of event ids, the matching total,
   * the tab counts, the totals and the Event choices; then the events', sessions', speakers' and
   * open polls' details of exactly the page's events.
   */
  async listOverview(params: {
    scope: OverviewScope;
    /** The moment "live" and "upcoming" are measured at. */
    at: Date;
    status: OverviewStatusFilter;
    eventId?: string;
    organizerId?: string;
    /** Leave out the sessions that have no poll. */
    withPolls?: boolean;
    limit: number;
    offset: number;
  }): Promise<{
    events: OverviewEventRow[];
    total: number;
    counts: OverviewTabCounts;
    totals: OverviewTotalsDto;
    eventOptions: { id: string; title: string }[];
  }> {
    const { scope, at } = params;
    const filters = {
      eventId: params.eventId,
      organizerId: params.organizerId,
      withPolls: params.withPolls,
    };
    // What the page lists, and what the figures cover (every status, so the tabs add up).
    const reach = inReach(scope, filters);
    const matches = and(reach, statusCondition(params.status, at));
    const {
      pollAgg,
      voteAgg,
      seatAgg,
      openN,
      closedN,
      draftN,
      pollsN,
      votesN,
      votersN,
      seatsN,
    } = buildAggregates(at, reach);

    // Where an event stands: 0 = a session running, 1 = only upcoming, 2 = all over.
    const sessionRank = sql`case
      when ${liveAt(at)} then 0
      when ${upcomingAt(at)} then 1
      else 2
    end`;
    const eventRank = sql`min(${sessionRank})`;

    const [eventPage, [totalRow], [countRow], [totalsRow], eventOptions] =
      await Promise.all([
        db
          .select({ eventId: eventsTable.id })
          .from(sessionsTable)
          .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
          .where(matches)
          .groupBy(eventsTable.id)
          .orderBy(
            asc(eventRank),
            asc(
              sql`case when ${eventRank} < 2 then min(${sessionsTable.startAt}) end`,
            ),
            desc(
              sql`case when ${eventRank} = 2 then max(${sessionsTable.startAt}) end`,
            ),
            asc(eventsTable.id),
          )
          .limit(params.limit)
          .offset(params.offset),
        db
          .select({
            total: sql<number>`count(distinct ${eventsTable.id})::int`,
          })
          .from(sessionsTable)
          .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
          .where(matches),
        // One scan for every tab: count(*) filter (where ...) counts only the rows that match.
        db
          .select({
            all: sql<number>`count(*)::int`,
            live: sql<number>`(count(*) filter (where ${liveAt(at)}))::int`,
            upcoming: sql<number>`(count(*) filter (where ${upcomingAt(at)}))::int`,
            closed: sql<number>`(count(*) filter (where ${hasClosedPoll(at)}))::int`,
          })
          .from(sessionsTable)
          .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
          .where(reach),
        db
          .select({
            events: sql<number>`count(distinct ${eventsTable.id})::int`,
            eventsUsingPolls: sql<number>`(count(distinct ${eventsTable.id}) filter (where ${pollsN} > 0))::int`,
            eventsWithOpenPoll: sql<number>`(count(distinct ${eventsTable.id}) filter (where ${openN} > 0))::int`,
            organizers: sql<number>`count(distinct ${eventsTable.organizerId})::int`,
            sessions: sql<number>`count(*)::int`,
            sessionsWithPolls: sql<number>`(count(*) filter (where ${pollsN} > 0))::int`,
            sessionsWithOpenPoll: sql<number>`(count(*) filter (where ${openN} > 0))::int`,
            liveSessions: sql<number>`(count(*) filter (where ${liveAt(at)}))::int`,
            polls: sql<number>`coalesce(sum(${pollsN}), 0)::int`,
            openPolls: sql<number>`coalesce(sum(${openN}), 0)::int`,
            votes: sql<number>`coalesce(sum(${votesN}), 0)::int`,
            // The reach of a session is its voters over its seats, capped at 100; the average
            // is of the sessions that have one, so a session nobody voted in does not pull it down.
            averageReach: sql<
              number | null
            >`(round(avg(least(100, round(100.0 * ${votersN} / nullif(${seatsN}, 0)))) filter (where ${votersN} > 0 and ${seatsN} > 0)))::int`,
          })
          .from(sessionsTable)
          .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
          .leftJoin(pollAgg, eq(pollAgg.sessionId, sessionsTable.id))
          .leftJoin(voteAgg, eq(voteAgg.sessionId, sessionsTable.id))
          .leftJoin(seatAgg, eq(seatAgg.sessionId, sessionsTable.id))
          .where(reach),
        // The Event select offers every event in reach (narrowed to one organizer when the admin
        // chose one), not only the page's.
        db
          .selectDistinct({ id: eventsTable.id, title: eventsTable.title })
          .from(sessionsTable)
          .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
          .where(
            inReach(scope, {
              organizerId: params.organizerId,
              withPolls: params.withPolls,
            }),
          )
          .orderBy(asc(eventsTable.title), asc(eventsTable.id)),
      ]);

    const counts: OverviewTabCounts = {
      all: countRow?.all ?? 0,
      live: countRow?.live ?? 0,
      upcoming: countRow?.upcoming ?? 0,
      closed: countRow?.closed ?? 0,
    };
    const totals: OverviewTotalsDto = {
      events: totalsRow?.events ?? 0,
      eventsUsingPolls: totalsRow?.eventsUsingPolls ?? 0,
      eventsWithOpenPoll: totalsRow?.eventsWithOpenPoll ?? 0,
      organizers: totalsRow?.organizers ?? 0,
      sessions: totalsRow?.sessions ?? 0,
      sessionsWithPolls: totalsRow?.sessionsWithPolls ?? 0,
      sessionsWithOpenPoll: totalsRow?.sessionsWithOpenPoll ?? 0,
      liveSessions: totalsRow?.liveSessions ?? 0,
      polls: totalsRow?.polls ?? 0,
      openPolls: totalsRow?.openPolls ?? 0,
      votes: totalsRow?.votes ?? 0,
      averageReach: totalsRow?.averageReach ?? null,
    };
    const total = totalRow?.total ?? 0;
    const eventIds = eventPage.map((row) => row.eventId);
    if (eventIds.length === 0) {
      return { events: [], total, counts, totals, eventOptions };
    }

    const [eventRows, sessionRows] = await Promise.all([
      db
        .select({
          id: eventsTable.id,
          title: eventsTable.title,
          startAt: eventsTable.startAt,
          endAt: eventsTable.endAt,
          timezone: eventsTable.timezone,
          venueName: venuesTable.name,
          venueCity: venuesTable.city,
          organizerId: organizerProfilesTable.id,
          organizerName: organizerProfilesTable.organizationName,
        })
        .from(eventsTable)
        .innerJoin(
          organizerProfilesTable,
          eq(organizerProfilesTable.id, eventsTable.organizerId),
        )
        .leftJoin(venuesTable, eq(venuesTable.id, eventsTable.venueId))
        .where(inArray(eventsTable.id, eventIds)),
      db
        .select({
          id: sessionsTable.id,
          eventId: sessionsTable.eventId,
          title: sessionsTable.title,
          startAt: sessionsTable.startAt,
          endAt: sessionsTable.endAt,
          hallName: hallsTable.name,
          open: sql<number>`${openN}::int`,
          closed: sql<number>`${closedN}::int`,
          draft: sql<number>`${draftN}::int`,
          votes: sql<number>`${votesN}::int`,
          voters: sql<number>`${votersN}::int`,
          roomSize: sql<number>`${seatsN}::int`,
        })
        .from(sessionsTable)
        .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
        .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
        .leftJoin(pollAgg, eq(pollAgg.sessionId, sessionsTable.id))
        .leftJoin(voteAgg, eq(voteAgg.sessionId, sessionsTable.id))
        .leftJoin(seatAgg, eq(seatAgg.sessionId, sessionsTable.id))
        .where(and(matches, inArray(sessionsTable.eventId, eventIds)))
        .orderBy(asc(sessionsTable.startAt), asc(sessionsTable.id)),
    ]);

    const sessionIds = sessionRows.map((row) => row.id);
    const [speakerRows, openPollRows] =
      sessionIds.length === 0
        ? [[], []]
        : await Promise.all([
            db
              .select({
                sessionId: sessionSpeakersTable.sessionId,
                firstName: usersTable.firstName,
                lastName: usersTable.lastName,
              })
              .from(sessionSpeakersTable)
              .innerJoin(
                speakersProfilesTable,
                eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
              )
              .innerJoin(
                usersTable,
                eq(usersTable.id, speakersProfilesTable.userId),
              )
              .where(inArray(sessionSpeakersTable.sessionId, sessionIds))
              .orderBy(
                asc(sessionSpeakersTable.displayOrder),
                asc(usersTable.firstName),
              ),
            db
              .select({
                id: pollsTable.id,
                sessionId: pollsTable.sessionId,
                question: pollsTable.question,
                openedAt: pollsTable.openedAt,
                votes: sql<number>`(
                  select count(distinct ${pollVotesTable.userId})::int
                  from ${pollVotesTable}
                  where ${pollVotesTable.pollId} = ${pollsTable.id}
                )`,
              })
              .from(pollsTable)
              .where(
                and(isOpenAt(at), inArray(pollsTable.sessionId, sessionIds)),
              )
              // The most recently opened first: a session shows one open poll.
              .orderBy(desc(pollsTable.openedAt), asc(pollsTable.id)),
          ]);

    const speakersOf = new Map<string, string[]>();
    for (const row of speakerRows) {
      speakersOf.set(row.sessionId, [
        ...(speakersOf.get(row.sessionId) ?? []),
        `${row.firstName} ${row.lastName}`.trim(),
      ]);
    }
    const openPollOf = new Map<string, OverviewOpenPollRow>();
    for (const row of openPollRows) {
      // The list is newest first, so the first one seen for a session is the one to show.
      if (row.openedAt && !openPollOf.has(row.sessionId)) {
        openPollOf.set(row.sessionId, {
          id: row.id,
          question: row.question,
          votes: row.votes,
          openedAt: row.openedAt,
        });
      }
    }

    const sessionsOf = new Map<string, OverviewSessionRow[]>();
    for (const row of sessionRows) {
      // Both are set for a scheduled session (the query asks for it); the check is for the type.
      if (!row.startAt || !row.endAt) continue;
      sessionsOf.set(row.eventId, [
        ...(sessionsOf.get(row.eventId) ?? []),
        {
          id: row.id,
          title: row.title,
          startAt: row.startAt,
          endAt: row.endAt,
          hallName: row.hallName,
          speakers: speakersOf.get(row.id) ?? [],
          open: row.open,
          closed: row.closed,
          draft: row.draft,
          votes: row.votes,
          voters: row.voters,
          roomSize: row.roomSize,
          openPoll: openPollOf.get(row.id) ?? null,
        },
      ]);
    }

    // Back in the order of the page: the events' own query has no order.
    const byId = new Map(eventRows.map((row) => [row.id, row]));
    const events = eventIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [{ ...row, sessions: sessionsOf.get(id) ?? [] }] : [];
    });

    return { events, total, counts, totals, eventOptions };
  },
};

export type PollOverviewRepository = typeof pollOverviewRepository;
