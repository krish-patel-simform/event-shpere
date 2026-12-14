import "server-only";
import { and, asc, desc, eq, gte, ilike, sql, type SQL } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { escapeLike } from "../../../db/escape-like";
import { heldSessionSeat } from "../../../db/seat-holds";
import {
  eventsTable,
  hallsTable,
  sessionCheckInsTable,
  sessionRegistrationsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
  usersTable,
} from "../../../db/schemas";
import type {
  MySessionSort,
  MySessionStatus,
  MySessionTabCounts,
} from "../schemas/my-sessions.schemas";

export type MySessionRow = {
  id: string;
  title: string;
  type: typeof sessionsTable.$inferSelect.type;
  mode: typeof sessionsTable.$inferSelect.mode;
  status: typeof sessionsTable.$inferSelect.status;
  startAt: Date | null;
  endAt: Date | null;
  updatedAt: Date;
  price: number;
  hallName: string | null;
  /** Seats in the hall; null = no hall (online). */
  hallCapacity: number | null;
  /** Seats booked or held by someone paying right now (cancelled bookings are not counted). */
  booked: number;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  eventTimezone: string;
  eventStatus: typeof eventsTable.$inferSelect.status;
};

/** The same row plus what only the session's own page needs. */
export type MySessionDetailRow = MySessionRow & {
  /** The join link of an online or hybrid session. */
  onlineUrl: string | null;
};

/**
 * Which sessions a tab holds, by the database clock. A scheduled session always has times (a
 * check constraint), so `end_at` is set for both `scheduled` and `past`.
 */
export function statusCondition(status: MySessionStatus): SQL | undefined {
  switch (status) {
    case "all":
      return undefined;
    case "scheduled":
      return and(
        eq(sessionsTable.status, "scheduled"),
        sql`${sessionsTable.endAt} > now()`,
      );
    case "past":
      return and(
        eq(sessionsTable.status, "scheduled"),
        sql`${sessionsTable.endAt} <= now()`,
      );
    case "draft":
      return eq(sessionsTable.status, "draft");
    case "cancelled":
      return eq(sessionsTable.status, "cancelled");
  }
}

/**
 * Seats booked, plus those held while their buyer pays (the same rule every seat count uses). A
 * function of `at` and not a constant: a hold that has ended must stop counting, so the moment is
 * taken on every request, never once when the module loads.
 */
export const bookedAt = (at: Date) => sql<number>`(
  select count(*)::int from ${sessionRegistrationsTable}
  where ${sessionRegistrationsTable.sessionId} = ${sessionsTable.id}
    and (${sessionRegistrationsTable.status} = 'registered'
      or ${heldSessionSeat(at)})
)`;

/**
 * Where a session sits in the "soonest first" order: 0 = placed and not over, 1 = not placed yet,
 * 2 = over. The sort below goes by this first, so upcoming sessions come before drafts and past
 * ones come last.
 */
const dateGroup = sql`case
  when ${sessionsTable.startAt} is null then 1
  when ${sessionsTable.endAt} <= now() then 2
  else 0
end`;

/**
 * Upcoming: the soonest first. Not placed: the most recently edited first. Past: the most recent
 * first. Each `case` is null outside its own group, which is harmless: inside one group every
 * row is null or not null together, so the other groups' columns never decide the order. id
 * breaks ties, so paging never shows a session twice or skips one.
 */
export const byDate = [
  asc(dateGroup),
  asc(sql`case when ${dateGroup} = 0 then ${sessionsTable.startAt} end`),
  desc(sql`case when ${dateGroup} = 2 then ${sessionsTable.startAt} end`),
  desc(sessionsTable.updatedAt),
  asc(sessionsTable.id),
];

export const mySessionRepository = {
  /**
   * One page of the sessions this speaker presents, with how many each tab holds and the events
   * they have sessions in. The speaker is found through their speaker profile (one per user), so
   * a session is theirs only when `session_speakers` links it to that profile: someone else's
   * session can never match, whatever the query says.
   *
   * Three queries, run together: the page, the matching total, and the numbers around the list
   * (the counts per tab and the events for the select, which ignore the search, event and format
   * filters, like the tabs of the page). A page here is plain rows (one row = one session, and a
   * speaker appears once per session), so LIMIT/OFFSET on the joined query is safe.
   */
  async listForSpeaker(params: {
    /** users.id of the signed-in speaker. */
    userId: string;
    status: MySessionStatus;
    search?: string;
    eventId?: string;
    type?: MySessionRow["type"];
    sort: MySessionSort;
    limit: number;
    offset: number;
  }): Promise<{
    rows: MySessionRow[];
    total: number;
    counts: MySessionTabCounts;
    events: { id: string; title: string }[];
  }> {
    const booked = bookedAt(new Date());
    const byRegistrations = [
      desc(booked),
      asc(sessionsTable.title),
      asc(sessionsTable.id),
    ];
    const mine = eq(speakersProfilesTable.userId, params.userId);
    const matches = and(
      mine,
      statusCondition(params.status),
      params.search
        ? ilike(sessionsTable.title, `%${escapeLike(params.search)}%`)
        : undefined,
      params.eventId ? eq(sessionsTable.eventId, params.eventId) : undefined,
      params.type ? eq(sessionsTable.type, params.type) : undefined,
    );

    const [rows, [totalRow], [countRow], events] = await Promise.all([
      db
        .select({
          id: sessionsTable.id,
          title: sessionsTable.title,
          type: sessionsTable.type,
          mode: sessionsTable.mode,
          status: sessionsTable.status,
          startAt: sessionsTable.startAt,
          endAt: sessionsTable.endAt,
          updatedAt: sessionsTable.updatedAt,
          price: sessionsTable.price,
          hallName: hallsTable.name,
          hallCapacity: hallsTable.capacity,
          booked,
          eventId: eventsTable.id,
          eventSlug: eventsTable.slug,
          eventTitle: eventsTable.title,
          eventTimezone: eventsTable.timezone,
          eventStatus: eventsTable.status,
        })
        .from(sessionsTable)
        .innerJoin(
          sessionSpeakersTable,
          eq(sessionSpeakersTable.sessionId, sessionsTable.id),
        )
        .innerJoin(
          speakersProfilesTable,
          eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
        )
        .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
        .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
        .where(matches)
        .orderBy(
          ...(params.sort === "registrations" ? byRegistrations : byDate),
        )
        .limit(params.limit)
        .offset(params.offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(sessionsTable)
        .innerJoin(
          sessionSpeakersTable,
          eq(sessionSpeakersTable.sessionId, sessionsTable.id),
        )
        .innerJoin(
          speakersProfilesTable,
          eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
        )
        .where(matches),
      // One scan for every tab: count(*) filter (where ...) counts only the rows that match.
      db
        .select({
          all: sql<number>`count(*)::int`,
          scheduled: sql<number>`(count(*) filter (where ${statusCondition("scheduled")}))::int`,
          draft: sql<number>`(count(*) filter (where ${statusCondition("draft")}))::int`,
          cancelled: sql<number>`(count(*) filter (where ${statusCondition("cancelled")}))::int`,
          past: sql<number>`(count(*) filter (where ${statusCondition("past")}))::int`,
        })
        .from(sessionsTable)
        .innerJoin(
          sessionSpeakersTable,
          eq(sessionSpeakersTable.sessionId, sessionsTable.id),
        )
        .innerJoin(
          speakersProfilesTable,
          eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
        )
        .where(mine),
      db
        .selectDistinct({ id: eventsTable.id, title: eventsTable.title })
        .from(sessionsTable)
        .innerJoin(
          sessionSpeakersTable,
          eq(sessionSpeakersTable.sessionId, sessionsTable.id),
        )
        .innerJoin(
          speakersProfilesTable,
          eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
        )
        .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
        .where(mine)
        .orderBy(asc(eventsTable.title), asc(eventsTable.id)),
    ]);

    return {
      rows,
      total: totalRow?.total ?? 0,
      counts: {
        all: countRow?.all ?? 0,
        scheduled: countRow?.scheduled ?? 0,
        draft: countRow?.draft ?? 0,
        cancelled: countRow?.cancelled ?? 0,
        past: countRow?.past ?? 0,
      },
      events,
    };
  },

  /**
   * One session, but only when this speaker presents it: it is found through the same link
   * (`session_speakers` → their speaker profile) as the list, so another speaker's session, or
   * an id that does not exist, is simply null. The caller answers 404 for both.
   */
  async findForSpeaker(params: {
    /** users.id of the signed-in speaker. */
    userId: string;
    sessionId: string;
  }): Promise<MySessionDetailRow | null> {
    const [row] = await db
      .select({
        id: sessionsTable.id,
        title: sessionsTable.title,
        type: sessionsTable.type,
        mode: sessionsTable.mode,
        status: sessionsTable.status,
        startAt: sessionsTable.startAt,
        endAt: sessionsTable.endAt,
        updatedAt: sessionsTable.updatedAt,
        price: sessionsTable.price,
        onlineUrl: sessionsTable.onlineUrl,
        hallName: hallsTable.name,
        hallCapacity: hallsTable.capacity,
        booked: bookedAt(new Date()),
        eventId: eventsTable.id,
        eventSlug: eventsTable.slug,
        eventTitle: eventsTable.title,
        eventTimezone: eventsTable.timezone,
        eventStatus: eventsTable.status,
      })
      .from(sessionsTable)
      .innerJoin(
        sessionSpeakersTable,
        eq(sessionSpeakersTable.sessionId, sessionsTable.id),
      )
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(
        and(
          eq(sessionsTable.id, params.sessionId),
          eq(speakersProfilesTable.userId, params.userId),
        ),
      )
      .limit(1);
    return row ?? null;
  },

  /** Everyone presenting the session, in the order the organizer set; `isYou` marks the caller. */
  async listSpeakers(params: { sessionId: string; userId: string }): Promise<
    {
      firstName: string;
      lastName: string;
      role: typeof sessionSpeakersTable.$inferSelect.role;
      isYou: boolean;
    }[]
  > {
    const rows = await db
      .select({
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        role: sessionSpeakersTable.role,
        userId: usersTable.id,
      })
      .from(sessionSpeakersTable)
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .innerJoin(usersTable, eq(usersTable.id, speakersProfilesTable.userId))
      .where(eq(sessionSpeakersTable.sessionId, params.sessionId))
      .orderBy(
        asc(sessionSpeakersTable.displayOrder),
        asc(usersTable.firstName),
        asc(usersTable.lastName),
      );
    return rows.map(({ userId, ...row }) => ({
      ...row,
      isYou: userId === params.userId,
    }));
  },

  /**
   * New bookings per calendar day, in the given zone, from `since` on: only seats that stand
   * (registered), so a cancelled booking is not counted. Days with none are absent: the caller
   * fills them with zero. The day text is built in SQL, so it matches the event's own calendar.
   */
  async countRegistrationsByDay(params: {
    sessionId: string;
    timezone: string;
    since: Date;
  }): Promise<{ day: string; count: number }[]> {
    return (
      db
        .select({
          day: sql<string>`to_char(${sessionRegistrationsTable.registeredAt} at time zone ${params.timezone}, 'YYYY-MM-DD')`,
          count: sql<number>`count(*)::int`,
        })
        .from(sessionRegistrationsTable)
        .where(
          and(
            eq(sessionRegistrationsTable.sessionId, params.sessionId),
            eq(sessionRegistrationsTable.status, "registered"),
            gte(sessionRegistrationsTable.registeredAt, params.since),
          ),
        )
        // Grouped by the first output column: a bound parameter (the zone) written twice would
        // be two different values to Postgres, which then refuses to group by it.
        .groupBy(sql`1`)
    );
  },

  /** People who walked into the session (one check-in per booking). */
  async countCheckIns(sessionId: string): Promise<number> {
    const [row] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(sessionCheckInsTable)
      .innerJoin(
        sessionRegistrationsTable,
        eq(
          sessionRegistrationsTable.id,
          sessionCheckInsTable.sessionRegistrationId,
        ),
      )
      .where(eq(sessionRegistrationsTable.sessionId, sessionId));
    return row?.total ?? 0;
  },
};

export type MySessionRepository = typeof mySessionRepository;
