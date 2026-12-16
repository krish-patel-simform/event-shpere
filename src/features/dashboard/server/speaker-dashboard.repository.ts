import "server-only";
import {
  and,
  asc,
  eq,
  gt,
  gte,
  lt,
  notExists,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../../../db/dbClient";
import {
  eventsTable,
  pollsTable,
  sessionRegistrationsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
} from "../../../db/schemas";

// Every method takes the signed-in speaker's USER id and uses it in its WHERE, through the speaker
// profile (speaker_profiles.user_id): a session is theirs only when `session_speakers` links it to
// that profile. The service passes `actor.id` from the login; nothing here reads an id from a
// request, so a query can never be pointed at another speaker's sessions. A session has one
// `session_speakers` row per speaker, so each session of this speaker is counted once.

/** One "prepare a poll" to-do as the database gives it. */
export type SessionWithoutPollRow = {
  id: string;
  title: string;
  startAt: Date;
  timezone: string;
};

// `count(*) filter (where ...)` counts several things in ONE scan. ::int because count() is a
// bigint in Postgres, which node-postgres would hand back as a string.
const countWhere = (condition: SQL | undefined) =>
  sql<number>`(count(*) filter (where ${condition ?? sql`true`}))::int`;

/** The day (IST) a timestamp falls in, as "yyyy-mm-dd". Used in SELECT and GROUP BY alike. */
const dayOf = (column: PgColumn) =>
  sql<string>`to_char(date_trunc('day', ${column} at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')`;

const isMine = (userId: string) => eq(speakersProfilesTable.userId, userId);

/** Bookings that count: still on, for a session that is scheduled (not a draft or cancelled one). */
const liveBooking = and(
  eq(sessionRegistrationsTable.status, "registered"),
  eq(sessionsTable.status, "scheduled"),
);

export const speakerDashboardRepository = {
  //* The KPI cards: two small queries the service sends together (Promise.all).

  /**
   * The speaker's sessions by what they see, in one scan: "upcoming" is scheduled and not over
   * (`end_at > now`), "draft" is not placed in time yet. A cancelled session is neither.
   */
  async countSessions(
    userId: string,
    now: Date,
  ): Promise<{ upcoming: number; draft: number }> {
    const [row] = await db
      .select({
        upcoming: countWhere(
          and(
            eq(sessionsTable.status, "scheduled"),
            gt(sessionsTable.endAt, now),
          ),
        ),
        draft: countWhere(eq(sessionsTable.status, "draft")),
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
      .where(isMine(userId));
    return row ?? { upcoming: 0, draft: 0 };
  },

  /** Bookings still on across the speaker's sessions, and those made since `weekStart`. */
  async countRegistrations(
    userId: string,
    weekStart: Date,
  ): Promise<{ total: number; thisWeek: number }> {
    const [row] = await db
      .select({
        total: sql<number>`count(*)::int`,
        thisWeek: countWhere(
          gte(sessionRegistrationsTable.registeredAt, weekStart),
        ),
      })
      .from(sessionRegistrationsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
      )
      .innerJoin(
        sessionSpeakersTable,
        eq(sessionSpeakersTable.sessionId, sessionsTable.id),
      )
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .where(and(isMine(userId), liveBooking));
    return row ?? { total: 0, thisWeek: 0 };
  },

  //* The registrations chart: a running total, so two reads (the days, and what came before).

  /**
   * Bookings still on, counted per day (IST) from `since` on. A day with none has no row (the
   * service fills it in).
   */
  async countRegistrationsByDay(
    userId: string,
    since: Date,
  ): Promise<{ date: string; total: number }[]> {
    const day = dayOf(sessionRegistrationsTable.registeredAt);
    return db
      .select({ date: day, total: sql<number>`count(*)::int` })
      .from(sessionRegistrationsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
      )
      .innerJoin(
        sessionSpeakersTable,
        eq(sessionSpeakersTable.sessionId, sessionsTable.id),
      )
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .where(
        and(
          isMine(userId),
          liveBooking,
          gte(sessionRegistrationsTable.registeredAt, since),
        ),
      )
      .groupBy(day);
  },

  /**
   * Bookings still on that were made BEFORE `before`: where the running total starts on the
   * chart's first day. Without it the line would begin at zero whatever came earlier.
   */
  async countRegistrationsBefore(
    userId: string,
    before: Date,
  ): Promise<number> {
    const [row] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(sessionRegistrationsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
      )
      .innerJoin(
        sessionSpeakersTable,
        eq(sessionSpeakersTable.sessionId, sessionsTable.id),
      )
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .where(
        and(
          isMine(userId),
          liveBooking,
          lt(sessionRegistrationsTable.registeredAt, before),
        ),
      );
    return row?.total ?? 0;
  },

  //* To-dos.

  /**
   * The speaker's scheduled sessions that are not over and have no poll yet (a draft poll counts
   * as a poll: the speaker has started), soonest first, at most `limit`. The event's status is
   * not checked: the to-do is about getting ready, and the session page says when a poll can open.
   */
  async listUpcomingSessionsWithoutPoll(
    userId: string,
    now: Date,
    limit: number,
  ): Promise<SessionWithoutPollRow[]> {
    const rows = await db
      .select({
        id: sessionsTable.id,
        title: sessionsTable.title,
        startAt: sessionsTable.startAt,
        timezone: eventsTable.timezone,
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
      .where(
        and(
          isMine(userId),
          eq(sessionsTable.status, "scheduled"),
          gt(sessionsTable.endAt, now),
          notExists(
            db
              .select({ one: sql`1` })
              .from(pollsTable)
              .where(eq(pollsTable.sessionId, sessionsTable.id)),
          ),
        ),
      )
      // id breaks ties, so the list never changes order between two calls.
      .orderBy(asc(sessionsTable.startAt), asc(sessionsTable.id))
      .limit(limit);

    // A scheduled session always has its times (a check constraint), so startAt is never null
    // here; the filter only narrows the type.
    return rows.flatMap((row) =>
      row.startAt ? [{ ...row, startAt: row.startAt }] : [],
    );
  },
};

export type SpeakerDashboardRepository = typeof speakerDashboardRepository;
