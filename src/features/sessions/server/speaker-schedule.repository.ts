import "server-only";
import {
  and,
  asc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../../db/dbClient";
import {
  eventsTable,
  hallsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
  usersTable,
} from "../../../db/schemas";
import type {
  ScheduleDayDto,
  ScheduleScope,
} from "../schemas/speaker-schedule.schemas";
import { bookedAt } from "./my-session.repository";

// Every method takes the signed-in speaker's USER id and uses it in its WHERE, through the speaker
// profile (speaker_profiles.user_id). The service passes `actor.id` from the login; nothing here
// reads an id from a request, so a query can never be pointed at another speaker's sessions.
//
// What the schedule may show, by scope:
//  - mine: a session the speaker presents, scheduled or cancelled, in a published or cancelled
//    event (so the speaker learns of a cancellation); never a draft or an event still in draft.
//  - programme: the same, plus every OTHER scheduled session of a published event the speaker
//    presents in. Drafts, cancelled sessions of others and unpublished events never show.

/** The IST day a session starts on, "2026-12-09". IST has no daylight saving, so this is exact. */
const istDay = sql<string>`to_char(${sessionsTable.startAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;

/** The session's `session_speakers` row for this speaker exists. */
function presentedBy(userId: string) {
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
          eq(speakersProfilesTable.userId, userId),
        ),
      ),
  );
}

/** The session's event is one this speaker presents at least one session in. */
function inEventOfSpeaker(userId: string) {
  const theirs = alias(sessionsTable, "their_session");
  return inArray(
    sessionsTable.eventId,
    db
      .select({ eventId: theirs.eventId })
      .from(theirs)
      .innerJoin(
        sessionSpeakersTable,
        eq(sessionSpeakersTable.sessionId, theirs.id),
      )
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .where(eq(speakersProfilesTable.userId, userId)),
  );
}

/** The sessions the schedule may list for this speaker and scope (the day is added by the caller). */
function visible(userId: string, scope: ScheduleScope): SQL | undefined {
  const mine = and(
    inArray(sessionsTable.status, ["scheduled", "cancelled"]),
    inArray(eventsTable.status, ["published", "cancelled"]),
    presentedBy(userId),
  );
  const placed = and(
    isNotNull(sessionsTable.startAt),
    isNotNull(sessionsTable.endAt),
  );
  if (scope === "mine") return and(placed, mine);
  const othersLive = and(
    eq(sessionsTable.status, "scheduled"),
    eq(eventsTable.status, "published"),
    inEventOfSpeaker(userId),
  );
  return and(placed, or(mine, othersLive));
}

export type ScheduleRow = {
  id: string;
  title: string;
  type: typeof sessionsTable.$inferSelect.type;
  mode: typeof sessionsTable.$inferSelect.mode;
  status: typeof sessionsTable.$inferSelect.status;
  startAt: Date | null;
  endAt: Date | null;
  hallName: string | null;
  /** Seats in the hall; null = no hall (online). */
  hallCapacity: number | null;
  /** Seats booked or held by someone paying right now. */
  booked: number;
  isMine: boolean;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  eventTimezone: string;
  eventStatus: typeof eventsTable.$inferSelect.status;
  /** Everyone presenting, in the order the organizer set. */
  speakers: { firstName: string; lastName: string; isYou: boolean }[];
};

export const speakerScheduleRepository = {
  /**
   * The days that have a session in the scope, with how many: the dots on the calendar. One
   * grouped query; a speaker's schedule is small, so it is not limited to a range.
   */
  async listDays(params: {
    /** users.id of the signed-in speaker. */
    userId: string;
    scope: ScheduleScope;
  }): Promise<ScheduleDayDto[]> {
    const rows = await db
      .select({ date: istDay, count: sql<number>`count(*)::int` })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .where(visible(params.userId, params.scope))
      .groupBy(istDay)
      .orderBy(asc(istDay));
    return rows;
  },

  /**
   * One IST day's sessions, earliest first (`from` inclusive, `to` exclusive: the day's bounds),
   * each with everyone presenting. Two queries: the day's rows, then the presenters of exactly
   * those sessions (one query for all of them, not one per row).
   */
  async listDay(params: {
    userId: string;
    scope: ScheduleScope;
    from: Date;
    to: Date;
    /** The moment seat holds are judged at. */
    now: Date;
  }): Promise<ScheduleRow[]> {
    const rows = await db
      .select({
        id: sessionsTable.id,
        title: sessionsTable.title,
        type: sessionsTable.type,
        mode: sessionsTable.mode,
        status: sessionsTable.status,
        startAt: sessionsTable.startAt,
        endAt: sessionsTable.endAt,
        hallName: hallsTable.name,
        hallCapacity: hallsTable.capacity,
        booked: bookedAt(params.now),
        isMine: sql<boolean>`${presentedBy(params.userId)}`,
        eventId: eventsTable.id,
        eventSlug: eventsTable.slug,
        eventTitle: eventsTable.title,
        eventTimezone: eventsTable.timezone,
        eventStatus: eventsTable.status,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(
        and(
          visible(params.userId, params.scope),
          gte(sessionsTable.startAt, params.from),
          lt(sessionsTable.startAt, params.to),
        ),
      )
      .orderBy(
        asc(sessionsTable.startAt),
        asc(sessionsTable.endAt),
        asc(sessionsTable.id),
      );
    if (rows.length === 0) return [];

    const presenters = await db
      .select({
        sessionId: sessionSpeakersTable.sessionId,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        userId: usersTable.id,
      })
      .from(sessionSpeakersTable)
      .innerJoin(
        speakersProfilesTable,
        eq(speakersProfilesTable.id, sessionSpeakersTable.speakerId),
      )
      .innerJoin(usersTable, eq(usersTable.id, speakersProfilesTable.userId))
      .where(
        inArray(
          sessionSpeakersTable.sessionId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(
        asc(sessionSpeakersTable.displayOrder),
        asc(usersTable.firstName),
        asc(usersTable.lastName),
      );

    const bySession = new Map<string, ScheduleRow["speakers"]>();
    for (const presenter of presenters) {
      const list = bySession.get(presenter.sessionId) ?? [];
      list.push({
        firstName: presenter.firstName,
        lastName: presenter.lastName,
        isYou: presenter.userId === params.userId,
      });
      bySession.set(presenter.sessionId, list);
    }
    return rows.map((row) => ({
      ...row,
      speakers: bySession.get(row.id) ?? [],
    }));
  },
};

export type SpeakerScheduleRepository = typeof speakerScheduleRepository;
