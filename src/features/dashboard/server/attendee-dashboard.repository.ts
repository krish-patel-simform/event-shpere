import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventRegistrationsTable,
  eventsTable,
  pollVotesTable,
  sessionRegistrationsTable,
  sessionsTable,
} from "../../../db/schemas";

// Every method takes the signed-in user's id and uses it in its WHERE on the user_id of the table it
// counts. The service passes `actor.id` from the login; nothing here reads an id from a request,
// so a query can never be pointed at another person's registrations, seats or votes.

export const attendeeDashboardRepository = {
  //* The KPI cards: three small queries the service sends together (Promise.all).

  /**
   * Events the user holds a ticket for (status "registered") that are published and not over
   * (`end_at > now`). An event the organizer cancelled is not counted, nor is one that has ended.
   */
  async countUpcomingEvents(userId: string, now: Date): Promise<number> {
    const [row] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(eventRegistrationsTable)
      .innerJoin(
        eventsTable,
        eq(eventsTable.id, eventRegistrationsTable.eventId),
      )
      .where(
        and(
          eq(eventRegistrationsTable.userId, userId),
          eq(eventRegistrationsTable.status, "registered"),
          eq(eventsTable.status, "published"),
          gt(eventsTable.endAt, now),
        ),
      );
    return row?.total ?? 0;
  },

  /**
   * Seats the user holds (status "registered": a seat held while a payment is pending is not a
   * booking yet) in sessions that are going ahead (not cancelled or a draft), in a published event
   * that is current or upcoming (`end_at > now`).
   *
   * It is the EVENT that must not be over, not the session: in an event running today, the
   * sessions that already ended this morning are still part of what the person booked there. This
   * is the same set of events "My events" lists, so the card and the list agree.
   */
  async countUpcomingBookedSessions(
    userId: string,
    now: Date,
  ): Promise<number> {
    const [row] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(sessionRegistrationsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, sessionRegistrationsTable.sessionId),
      )
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .where(
        and(
          eq(sessionRegistrationsTable.userId, userId),
          eq(sessionRegistrationsTable.status, "registered"),
          eq(sessionsTable.status, "scheduled"),
          eq(eventsTable.status, "published"),
          gt(eventsTable.endAt, now),
        ),
      );
    return row?.total ?? 0;
  },

  /**
   * Different polls the user voted in. A multiple-choice vote is one row per option, so the polls
   * are counted distinct: three ticked options are still one poll.
   */
  async countPollsVoted(userId: string): Promise<number> {
    const [row] = await db
      .select({
        total: sql<number>`count(distinct ${pollVotesTable.pollId})::int`,
      })
      .from(pollVotesTable)
      .where(eq(pollVotesTable.userId, userId));
    return row?.total ?? 0;
  },
};

export type AttendeeDashboardRepository = typeof attendeeDashboardRepository;
