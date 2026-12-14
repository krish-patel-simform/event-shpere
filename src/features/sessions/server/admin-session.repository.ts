import "server-only";
import { and, eq, ilike, sql } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import { escapeLike } from "../../../db/escape-like";
import {
  eventsTable,
  hallsTable,
  organizerProfilesTable,
  sessionsTable,
} from "../../../db/schemas";
import type {
  MySessionStatus,
  MySessionTabCounts,
} from "../schemas/my-sessions.schemas";
import {
  bookedAt,
  byDate,
  statusCondition,
  type MySessionRow,
} from "./my-session.repository";

/** A speaker's row plus the organizer of the session's event. */
export type AdminSessionRow = MySessionRow & {
  /** organizer_profiles.id */
  organizerId: string;
  organizerName: string;
};

export const adminSessionRepository = {
  /**
   * One page of every session on the platform, with how many each tab holds. Nothing here is
   * scoped to a person: the caller (the service) has already checked that the actor may see
   * everything.
   *
   * Three queries, run together with Promise.all: the page, the matching total, and the count of
   * each tab (which ignores the search and the selects, like the tabs of the page). One row = one
   * session (an event has one organizer and a session has one hall), so LIMIT/OFFSET on the
   * joined query is safe. The events and organizers of the page's selects are not read here: they
   * come from their own APIs.
   */
  async listAll(params: {
    status: MySessionStatus;
    search?: string;
    eventId?: string;
    organizerId?: string;
    mode?: MySessionRow["mode"];
    type?: MySessionRow["type"];
    limit: number;
    offset: number;
  }): Promise<{
    rows: AdminSessionRow[];
    total: number;
    counts: MySessionTabCounts;
  }> {
    const matches = and(
      statusCondition(params.status),
      params.search
        ? ilike(sessionsTable.title, `%${escapeLike(params.search)}%`)
        : undefined,
      params.eventId ? eq(sessionsTable.eventId, params.eventId) : undefined,
      params.organizerId
        ? eq(eventsTable.organizerId, params.organizerId)
        : undefined,
      params.mode ? eq(sessionsTable.mode, params.mode) : undefined,
      params.type ? eq(sessionsTable.type, params.type) : undefined,
    );

    const [rows, [totalRow], [countRow]] = await Promise.all([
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
          booked: bookedAt(new Date()),
          eventId: eventsTable.id,
          eventSlug: eventsTable.slug,
          eventTitle: eventsTable.title,
          eventTimezone: eventsTable.timezone,
          eventStatus: eventsTable.status,
          organizerId: organizerProfilesTable.id,
          organizerName: organizerProfilesTable.organizationName,
        })
        .from(sessionsTable)
        .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
        .innerJoin(
          organizerProfilesTable,
          eq(organizerProfilesTable.id, eventsTable.organizerId),
        )
        .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
        .where(matches)
        .orderBy(...byDate)
        .limit(params.limit)
        .offset(params.offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(sessionsTable)
        .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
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
        .from(sessionsTable),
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
    };
  },
};

export type AdminSessionRepository = typeof adminSessionRepository;
