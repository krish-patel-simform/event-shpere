import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventsTable,
  hallsTable,
  pollOptionsTable,
  pollsTable,
  pollVotesTable,
  sessionRegistrationsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
  usersTable,
  venuesTable,
  type PollOptionRecord,
  type PollRecord,
} from "../../../db/schemas";

/** What a poll decision needs to know about the session it belongs to. */
export type PollSessionContext = {
  sessionId: string;
  sessionStatus: "draft" | "scheduled" | "cancelled";
  /** When the session ends; null only for a session that is not scheduled yet. */
  sessionEndAt: Date | null;
  eventId: string;
  /** events.organizer_id: an organizer PROFILE id, not a user id. */
  organizerId: string;
  eventStatus: "draft" | "published" | "cancelled";
};

export type PollWithOptions = PollRecord & { options: PollOptionRecord[] };

export type OptionInput = { label: string };

export type VoteTally = {
  /** option id → how many people picked it. */
  perOption: Map<string, number>;
  /** How many different people voted (not the sum of the options for a multiple-choice poll). */
  voters: number;
};

/** One session of the attendee's "my polls" list, with the polls the page asked for. */
export type MyPollSessionRow = {
  id: string;
  title: string;
  startAt: Date | null;
  endAt: Date | null;
  hallName: string | null;
  speakers: string[];
  /** People with a standing seat in the session. */
  roomSize: number;
  polls: PollWithOptions[];
};

export type MyPollEventRow = {
  event: {
    id: string;
    slug: string;
    title: string;
    startAt: Date;
    endAt: Date;
    timezone: string;
    venueName: string | null;
    venueCity: string | null;
  };
  sessions: MyPollSessionRow[];
};

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Whether a poll takes votes at `now`: it is open AND its planned closing time (if any) has not
 * come. Between that time and the moment `closeDue` runs, the row still says "open", but nobody
 * can vote.
 */
const isOpenAt = (
  poll: { status: PollRecord["status"]; closedAt: Date | null },
  now: Date,
) =>
  poll.status === "open" &&
  (poll.closedAt === null || poll.closedAt.getTime() > now.getTime());

const optionRows = (pollId: string, options: OptionInput[]) =>
  options.map((option, index) => ({
    pollId,
    label: option.label,
    sortOrder: index,
  }));

async function withOptions(rows: PollRecord[]): Promise<PollWithOptions[]> {
  if (rows.length === 0) return [];
  const options = await db
    .select()
    .from(pollOptionsTable)
    .where(
      inArray(
        pollOptionsTable.pollId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(pollOptionsTable.sortOrder));
  return rows.map((row) => ({
    ...row,
    options: options.filter((option) => option.pollId === row.id),
  }));
}

/** The session and the event around a poll, as the attendee's screens show them. */
export type SessionDetails = {
  event: MyPollEventRow["event"];
  session: Omit<MyPollSessionRow, "polls">;
};

/**
 * The events, halls, speakers' names and head counts of these sessions, by session id. Two
 * queries run together: the sessions with their event, venue and hall, and the speakers. A
 * session id with no row is simply absent from the map.
 */
async function loadSessionDetails(
  sessionIds: string[],
): Promise<Map<string, SessionDetails>> {
  if (sessionIds.length === 0) return new Map();

  const [sessionRows, speakerRows] = await Promise.all([
    db
      .select({
        id: sessionsTable.id,
        title: sessionsTable.title,
        startAt: sessionsTable.startAt,
        endAt: sessionsTable.endAt,
        hallName: hallsTable.name,
        roomSize: sql<number>`(
          select count(*)::int from ${sessionRegistrationsTable}
          where ${sessionRegistrationsTable.sessionId} = ${sessionsTable.id}
            and ${sessionRegistrationsTable.status} = 'registered'
        )`,
        eventId: eventsTable.id,
        eventSlug: eventsTable.slug,
        eventTitle: eventsTable.title,
        eventStartAt: eventsTable.startAt,
        eventEndAt: eventsTable.endAt,
        eventTimezone: eventsTable.timezone,
        venueName: venuesTable.name,
        venueCity: venuesTable.city,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(venuesTable, eq(venuesTable.id, eventsTable.venueId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(inArray(sessionsTable.id, sessionIds)),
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
      .innerJoin(usersTable, eq(usersTable.id, speakersProfilesTable.userId))
      .where(inArray(sessionSpeakersTable.sessionId, sessionIds))
      .orderBy(
        asc(sessionSpeakersTable.displayOrder),
        asc(usersTable.firstName),
      ),
  ]);

  return new Map(
    sessionRows.map((row) => [
      row.id,
      {
        event: {
          id: row.eventId,
          slug: row.eventSlug,
          title: row.eventTitle,
          startAt: row.eventStartAt,
          endAt: row.eventEndAt,
          timezone: row.eventTimezone,
          venueName: row.venueName,
          venueCity: row.venueCity,
        },
        session: {
          id: row.id,
          title: row.title,
          startAt: row.startAt,
          endAt: row.endAt,
          hallName: row.hallName,
          speakers: speakerRows
            .filter((speaker) => speaker.sessionId === row.id)
            .map((speaker) =>
              `${speaker.firstName} ${speaker.lastName}`.trim(),
            ),
          roomSize: row.roomSize,
        },
      },
    ]),
  );
}

/** Two requests of one person for one poll run one after the other. */
async function lockPersonInPoll(
  tx: DbTransaction,
  pollId: string,
  userId: string,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`${pollId}:${userId}`}, 0))`,
  );
}

export const pollRepository = {
  async findSessionContext(
    sessionId: string,
  ): Promise<PollSessionContext | null> {
    const [row] = await db
      .select({
        sessionId: sessionsTable.id,
        sessionStatus: sessionsTable.status,
        sessionEndAt: sessionsTable.endAt,
        eventId: eventsTable.id,
        organizerId: eventsTable.organizerId,
        eventStatus: eventsTable.status,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .where(eq(sessionsTable.id, sessionId))
      .limit(1);
    return row ?? null;
  },

  /** Is this user (not speaker profile) one of the speakers of the session? */
  async isSpeakerOfSession(
    sessionId: string,
    userId: string,
  ): Promise<boolean> {
    const [row] = await db
      .select({ speakerId: sessionSpeakersTable.speakerId })
      .from(sessionSpeakersTable)
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .where(
        and(
          eq(sessionSpeakersTable.sessionId, sessionId),
          eq(speakersProfilesTable.userId, userId),
        ),
      )
      .limit(1);
    return Boolean(row);
  },

  /**
   * A seat in this session that stands (not cancelled, not waiting for payment). A session needs a
   * booking (`requires_registration` is always true), so the session booking, not the event
   * ticket, is what lets a person see and answer its polls.
   */
  async hasActiveSessionRegistration(
    sessionId: string,
    userId: string,
  ): Promise<boolean> {
    const [row] = await db
      .select({ id: sessionRegistrationsTable.id })
      .from(sessionRegistrationsTable)
      .where(
        and(
          eq(sessionRegistrationsTable.sessionId, sessionId),
          eq(sessionRegistrationsTable.userId, userId),
          eq(sessionRegistrationsTable.status, "registered"),
        ),
      )
      .limit(1);
    return Boolean(row);
  },

  async findPollById(pollId: string): Promise<PollWithOptions | null> {
    const [row] = await db
      .select()
      .from(pollsTable)
      .where(eq(pollsTable.id, pollId))
      .limit(1);
    if (!row) return null;
    const [poll] = await withOptions([row]);
    return poll ?? null;
  },

  /** Oldest first. `includeDrafts` is false for attendees. */
  async listBySession(
    sessionId: string,
    includeDrafts: boolean,
  ): Promise<PollWithOptions[]> {
    const rows = await db
      .select()
      .from(pollsTable)
      .where(
        and(
          eq(pollsTable.sessionId, sessionId),
          includeDrafts
            ? undefined
            : inArray(pollsTable.status, ["open", "closed"]),
        ),
      )
      .orderBy(asc(pollsTable.createdAt));
    return withOptions(rows);
  },

  /**
   * A page of the EVENTS where the person has a standing seat in a session with a poll in this
   * status, each with those sessions and their polls, plus how many events, sessions and polls
   * the status has in all (across every page). Never a draft: `status` is open or closed.
   *
   * A page is a number of EVENTS, so the rows that make up an event can never be split between
   * two pages. That is why there is no single joined query with LIMIT: it would count rows (polls,
   * or polls x options), and a page could end in the middle of an event. Instead:
   *   1. totals and the page of event ids run together (GROUP BY event, so LIMIT counts events);
   *   2. the polls of exactly those events, already in the final order;
   *   3. the sessions (with their event, hall and head count) and the speakers' names of the
   *      sessions those polls belong to, plus the options of the polls;
   *   4. stitched together here: event → sessions → polls.
   * Events are ordered by their newest poll (`newest`) or their oldest (`oldest`), then by id so
   * paging never repeats or skips an event; sessions and polls follow the same direction.
   */
  async listMyPollEvents(params: {
    userId: string;
    status: "open" | "closed";
    order: "newest" | "oldest";
    limit: number;
    offset: number;
  }): Promise<{
    groups: MyPollEventRow[];
    totalEvents: number;
    totalSessions: number;
    totalPolls: number;
  }> {
    const { userId, status } = params;
    const direction = params.order === "newest" ? desc : asc;
    // The polls this person may see: the status asked for, in a session where they hold a seat.
    const visible = and(
      eq(pollsTable.status, status),
      eq(sessionRegistrationsTable.userId, userId),
      eq(sessionRegistrationsTable.status, "registered"),
    );

    const [[totals], eventPage] = await Promise.all([
      db
        .select({
          events: sql<number>`count(distinct ${sessionsTable.eventId})::int`,
          sessions: sql<number>`count(distinct ${pollsTable.sessionId})::int`,
          polls: sql<number>`count(*)::int`,
        })
        .from(pollsTable)
        .innerJoin(sessionsTable, eq(sessionsTable.id, pollsTable.sessionId))
        .innerJoin(
          sessionRegistrationsTable,
          eq(sessionRegistrationsTable.sessionId, pollsTable.sessionId),
        )
        .where(visible),
      db
        .select({ eventId: sessionsTable.eventId })
        .from(pollsTable)
        .innerJoin(sessionsTable, eq(sessionsTable.id, pollsTable.sessionId))
        .innerJoin(
          sessionRegistrationsTable,
          eq(sessionRegistrationsTable.sessionId, pollsTable.sessionId),
        )
        .where(visible)
        // One row per event: its newest (or oldest) poll decides where it stands.
        .groupBy(sessionsTable.eventId)
        .orderBy(
          direction(sql`max(${pollsTable.openedAt})`),
          direction(sessionsTable.eventId),
        )
        .limit(params.limit)
        .offset(params.offset),
    ]);

    const totalEvents = totals?.events ?? 0;
    const totalSessions = totals?.sessions ?? 0;
    const totalPolls = totals?.polls ?? 0;
    if (eventPage.length === 0) {
      return { groups: [], totalEvents, totalSessions, totalPolls };
    }
    const eventIds = eventPage.map((row) => row.eventId);

    // Opened polls always have openedAt; id breaks ties so the order is stable.
    const pollRows = await db
      .select({ poll: pollsTable })
      .from(pollsTable)
      .innerJoin(sessionsTable, eq(sessionsTable.id, pollsTable.sessionId))
      .innerJoin(
        sessionRegistrationsTable,
        eq(sessionRegistrationsTable.sessionId, pollsTable.sessionId),
      )
      .where(and(visible, inArray(sessionsTable.eventId, eventIds)))
      .orderBy(direction(pollsTable.openedAt), direction(pollsTable.id));
    // A poll can close or vanish between the two queries; with none left there is nothing to show.
    if (pollRows.length === 0) {
      return { groups: [], totalEvents, totalSessions, totalPolls };
    }
    const polls = await withOptions(pollRows.map((row) => row.poll));

    // A Map keeps the sessions in the order they first appear, which is the order of their polls.
    const pollsBySession = new Map<string, PollWithOptions[]>();
    for (const poll of polls) {
      pollsBySession.set(poll.sessionId, [
        ...(pollsBySession.get(poll.sessionId) ?? []),
        poll,
      ]);
    }
    const sessionIds = [...pollsBySession.keys()];

    const details = await loadSessionDetails(sessionIds);

    const groups: MyPollEventRow[] = [];
    // The page's event ids are already in order: build one group per event, in that order.
    for (const eventId of eventIds) {
      const sessions: MyPollSessionRow[] = [];
      let event: MyPollEventRow["event"] | undefined;
      for (const sessionId of sessionIds) {
        const found = details.get(sessionId);
        if (!found || found.event.id !== eventId) continue;
        event ??= found.event;
        sessions.push({
          ...found.session,
          polls: pollsBySession.get(sessionId) ?? [],
        });
      }
      if (event) groups.push({ event, sessions });
    }

    return { groups, totalEvents, totalSessions, totalPolls };
  },

  /**
   * The event and the session around one poll (names, times, hall, speakers, head count): what
   * the poll's own page shows next to the question. The caller has already checked who may see
   * the poll; this reads context only.
   */
  async findSessionDetails(sessionId: string): Promise<SessionDetails | null> {
    const found = await loadSessionDetails([sessionId]);
    return found.get(sessionId) ?? null;
  },

  /** A poll and its options in one transaction: both exist or neither does. */
  async createDraft(values: {
    sessionId: string;
    createdBy: string;
    question: string;
    type: PollRecord["type"];
    showResults: boolean;
    options: OptionInput[];
  }): Promise<PollWithOptions> {
    return db.transaction(async (tx) => {
      const [poll] = await tx
        .insert(pollsTable)
        .values({
          sessionId: values.sessionId,
          createdBy: values.createdBy,
          question: values.question,
          type: values.type,
          showResults: values.showResults,
        })
        .returning();
      const options = await tx
        .insert(pollOptionsTable)
        .values(optionRows(poll.id, values.options))
        .returning();
      return {
        ...poll,
        options: options.sort((a, b) => a.sortOrder - b.sortOrder),
      };
    });
  },

  /**
   * Rewrites a DRAFT: the question, type and flag, and (when given) the whole option list. The
   * `status = 'draft'` guard is in the statement, so a poll that was opened a moment ago is left
   * alone. Null = no such draft any more.
   */
  async updateDraft(
    pollId: string,
    patch: {
      question?: string;
      type?: PollRecord["type"];
      showResults?: boolean;
      options?: OptionInput[];
    },
  ): Promise<PollWithOptions | null> {
    const { options, ...fields } = patch;
    const updated = await db.transaction(async (tx) => {
      const [poll] = await tx
        .update(pollsTable)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(pollsTable.id, pollId), eq(pollsTable.status, "draft")))
        .returning({ id: pollsTable.id });
      if (!poll) return false;
      if (options) {
        await tx
          .delete(pollOptionsTable)
          .where(eq(pollOptionsTable.pollId, pollId));
        await tx.insert(pollOptionsTable).values(optionRows(pollId, options));
      }
      return true;
    });
    return updated ? pollRepository.findPollById(pollId) : null;
  },

  /** Only the flag; allowed while the poll is open too. Null = the poll is closed or gone. */
  async updateShowResults(
    pollId: string,
    showResults: boolean,
  ): Promise<boolean> {
    const rows = await db
      .update(pollsTable)
      .set({ showResults, updatedAt: new Date() })
      .where(
        and(
          eq(pollsTable.id, pollId),
          inArray(pollsTable.status, ["draft", "open"]),
        ),
      )
      .returning({ id: pollsTable.id });
    return rows.length > 0;
  },

  /**
   * draft → open. `closedAt` is the planned closing time (the service has checked it is after
   * `at`); null = it stays open until someone closes it. A session may have several open polls.
   */
  async open(
    pollId: string,
    at: Date,
    closedAt: Date | null,
    /**
     * Runs INSIDE the transaction, only when THIS call opened the poll, with the people who hold a
     * seat in the poll's session. The service uses it to tell them the poll is open: the
     * notifications are saved or rolled back together with the opening.
     */
    onOpened?: (
      tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
      result: { seatHolderUserIds: string[] },
    ) => Promise<void>,
  ): Promise<boolean> {
    return db.transaction(async (tx) => {
      const rows = await tx
        .update(pollsTable)
        .set({ status: "open", openedAt: at, closedAt, updatedAt: at })
        .where(and(eq(pollsTable.id, pollId), eq(pollsTable.status, "draft")))
        .returning({ id: pollsTable.id, sessionId: pollsTable.sessionId });
      const opened = rows[0];
      if (!opened) return false;
      if (onOpened) {
        const seats = await tx
          .select({ userId: sessionRegistrationsTable.userId })
          .from(sessionRegistrationsTable)
          .where(
            and(
              eq(sessionRegistrationsTable.sessionId, opened.sessionId),
              eq(sessionRegistrationsTable.status, "registered"),
            ),
          );
        await onOpened(tx, {
          seatHolderUserIds: seats.map((seat) => seat.userId),
        });
      }
      return true;
    });
  },

  /**
   * open → closed by hand: `closed_at` becomes `at`, which replaces a planned time that has not
   * come yet. A poll whose planned time is already past is NOT closed here (the guard in the
   * statement): it is closed with that planned time by `closeDue`, never overwritten with "now".
   */
  async close(pollId: string, at: Date): Promise<boolean> {
    const rows = await db
      .update(pollsTable)
      .set({ status: "closed", closedAt: at, updatedAt: at })
      .where(
        and(
          eq(pollsTable.id, pollId),
          eq(pollsTable.status, "open"),
          or(isNull(pollsTable.closedAt), gt(pollsTable.closedAt, at)),
        ),
      )
      .returning({ id: pollsTable.id });
    return rows.length > 0;
  },

  /**
   * Closes the open polls whose planned closing time has come (`closed_at <= now`), keeping that
   * time as the real one. One session, or every session when `sessionId` is left out. Idempotent:
   * a poll already closed is not matched. Answers which polls it closed, so the caller can tell
   * the live stream.
   */
  async closeDue(
    now: Date,
    sessionId?: string,
  ): Promise<{ id: string; sessionId: string }[]> {
    return db
      .update(pollsTable)
      .set({ status: "closed", updatedAt: now })
      .where(
        and(
          eq(pollsTable.status, "open"),
          lte(pollsTable.closedAt, now),
          sessionId ? eq(pollsTable.sessionId, sessionId) : undefined,
        ),
      )
      .returning({ id: pollsTable.id, sessionId: pollsTable.sessionId });
  },

  /** Deletes a DRAFT (its options go with it). A poll that is open or closed is never deleted. */
  async deleteDraft(pollId: string): Promise<boolean> {
    const rows = await db
      .delete(pollsTable)
      .where(and(eq(pollsTable.id, pollId), eq(pollsTable.status, "draft")))
      .returning({ id: pollsTable.id });
    return rows.length > 0;
  },

  /**
   * Records a person's answer, only while the poll is open. The poll row is locked FOR SHARE, so
   * it cannot be closed between the check and the insert; the advisory lock makes two requests of
   * the same person run one after the other, so "already voted" is reliable for multiple choice
   * too (the unique index covers single choice by itself).
   */
  async castVotes(params: {
    pollId: string;
    userId: string;
    optionIds: string[];
    /** The moment of the vote: a poll whose planned closing time is not after it is closed. */
    now: Date;
  }): Promise<"voted" | "not_open" | "already_voted"> {
    return db.transaction(async (tx) => {
      await lockPersonInPoll(tx, params.pollId, params.userId);
      const [poll] = await tx
        .select({
          status: pollsTable.status,
          type: pollsTable.type,
          closedAt: pollsTable.closedAt,
        })
        .from(pollsTable)
        .where(eq(pollsTable.id, params.pollId))
        .for("share");
      if (!poll || !isOpenAt(poll, params.now)) return "not_open";

      const existing = await tx
        .select({ optionId: pollVotesTable.optionId })
        .from(pollVotesTable)
        .where(
          and(
            eq(pollVotesTable.pollId, params.pollId),
            eq(pollVotesTable.userId, params.userId),
          ),
        )
        .limit(1);
      if (existing.length > 0) return "already_voted";

      await tx.insert(pollVotesTable).values(
        params.optionIds.map((optionId) => ({
          pollId: params.pollId,
          userId: params.userId,
          optionId,
          pollType: poll.type,
        })),
      );
      return "voted";
    });
  },

  /** Takes a person's answer back, only while the poll is open. */
  async removeVotes(params: {
    pollId: string;
    userId: string;
    /** The moment of the request: a poll whose planned closing time is not after it is closed. */
    now: Date;
  }): Promise<"removed" | "not_open" | "no_vote"> {
    return db.transaction(async (tx) => {
      await lockPersonInPoll(tx, params.pollId, params.userId);
      const [poll] = await tx
        .select({ status: pollsTable.status, closedAt: pollsTable.closedAt })
        .from(pollsTable)
        .where(eq(pollsTable.id, params.pollId))
        .for("share");
      if (!poll || !isOpenAt(poll, params.now)) return "not_open";

      const rows = await tx
        .delete(pollVotesTable)
        .where(
          and(
            eq(pollVotesTable.pollId, params.pollId),
            eq(pollVotesTable.userId, params.userId),
          ),
        )
        .returning({ optionId: pollVotesTable.optionId });
      return rows.length > 0 ? "removed" : "no_vote";
    });
  },

  /** The option ids this person picked, per poll. */
  async findVotesOfUser(
    pollIds: string[],
    userId: string,
  ): Promise<Map<string, string[]>> {
    const byPoll = new Map<string, string[]>();
    if (pollIds.length === 0) return byPoll;
    const rows = await db
      .select({
        pollId: pollVotesTable.pollId,
        optionId: pollVotesTable.optionId,
      })
      .from(pollVotesTable)
      .where(
        and(
          inArray(pollVotesTable.pollId, pollIds),
          eq(pollVotesTable.userId, userId),
        ),
      );
    for (const row of rows) {
      byPoll.set(row.pollId, [...(byPoll.get(row.pollId) ?? []), row.optionId]);
    }
    return byPoll;
  },

  /**
   * Counts for the results of MANY polls in two queries, however many polls there are: the votes
   * per option and the number of different voters, each grouped by poll. Every asked poll is in
   * the answer; one without votes gets an empty tally (no options, zero voters).
   */
  async tallyMany(pollIds: string[]): Promise<Map<string, VoteTally>> {
    const tallies = new Map<string, VoteTally>(
      pollIds.map((pollId) => [pollId, { perOption: new Map(), voters: 0 }]),
    );
    if (pollIds.length === 0) return tallies;

    const [perOptionRows, voterRows] = await Promise.all([
      db
        .select({
          pollId: pollVotesTable.pollId,
          optionId: pollVotesTable.optionId,
          votes: sql<number>`count(*)::int`,
        })
        .from(pollVotesTable)
        .where(inArray(pollVotesTable.pollId, pollIds))
        .groupBy(pollVotesTable.pollId, pollVotesTable.optionId),
      db
        .select({
          pollId: pollVotesTable.pollId,
          voters: sql<number>`count(distinct ${pollVotesTable.userId})::int`,
        })
        .from(pollVotesTable)
        .where(inArray(pollVotesTable.pollId, pollIds))
        .groupBy(pollVotesTable.pollId),
    ]);

    for (const row of perOptionRows) {
      tallies.get(row.pollId)?.perOption.set(row.optionId, row.votes);
    }
    for (const row of voterRows) {
      const tally = tallies.get(row.pollId);
      if (tally) tally.voters = row.voters;
    }
    return tallies;
  },
};

export type PollRepository = typeof pollRepository;
