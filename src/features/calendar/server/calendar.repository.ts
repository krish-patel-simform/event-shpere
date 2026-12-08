import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  calendarConnectionsTable,
  calendarSyncedEventsTable,
  eventsTable,
  sessionsTable,
  venuesTable,
} from "../../../db/schemas";

/** What `db.transaction` hands to its callback: the same queries, inside the transaction. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ConnectionRow = typeof calendarConnectionsTable.$inferSelect;
export type SyncedEventRow = typeof calendarSyncedEventsTable.$inferSelect;

export type SaveSyncedEventInput = {
  userId: string;
  sessionId: string;
  googleEventId: string;
  calendarId: string;
};

export type SaveConnectionInput = {
  userId: string;
  googleEmail: string;
  /** Already encrypted: the repository never sees the raw token. */
  refreshTokenEncrypted: string;
  scope: string;
};

/**
 * Every query of the calendar feature. Rules live in the service; this only reads and writes.
 * Every method takes the user id: nothing here can reach another person's connection.
 */
export const calendarRepository = {
  /** Runs `work` in one database transaction: it commits when `work` returns, rolls back if it throws. */
  transaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(work);
  },

  /** The person's connection, or undefined when they never connected (or disconnected). */
  async findConnection(userId: string): Promise<ConnectionRow | undefined> {
    const rows = await db
      .select()
      .from(calendarConnectionsTable)
      .where(eq(calendarConnectionsTable.userId, userId))
      .limit(1);
    return rows[0];
  },

  /**
   * Saves a connection. Connecting again (a new Google account, or after `needs_reconnect`)
   * replaces the row: one row per person. `auto_sync` is kept, so a reconnect does not turn the
   * person's choice off.
   */
  async saveConnection(input: SaveConnectionInput): Promise<ConnectionRow> {
    const now = new Date();
    const rows = await db
      .insert(calendarConnectionsTable)
      .values({ ...input, status: "connected", connectedAt: now })
      .onConflictDoUpdate({
        target: calendarConnectionsTable.userId,
        set: {
          googleEmail: input.googleEmail,
          refreshTokenEncrypted: input.refreshTokenEncrypted,
          scope: input.scope,
          status: "connected",
          connectedAt: now,
        },
      })
      .returning();
    return rows[0];
  },

  /** Removes the person's connection. True when there was one. */
  async deleteConnection(userId: string, tx: DbTransaction): Promise<boolean> {
    const rows = await tx
      .delete(calendarConnectionsTable)
      .where(eq(calendarConnectionsTable.userId, userId))
      .returning({ userId: calendarConnectionsTable.userId });
    return rows.length > 0;
  },

  /** Google refused our refresh token (`invalid_grant`): the person must connect again. */
  async markNeedsReconnect(userId: string): Promise<void> {
    await db
      .update(calendarConnectionsTable)
      .set({ status: "needs_reconnect" })
      .where(eq(calendarConnectionsTable.userId, userId));
  },

  /** Every session of the person that sits in their Google Calendar, with the event's id there. */
  async listSyncedEvents(userId: string): Promise<SyncedEventRow[]> {
    return db
      .select()
      .from(calendarSyncedEventsTable)
      .where(eq(calendarSyncedEventsTable.userId, userId));
  },

  /** The synced rows of these sessions only (the person's own): which Google event each one is. */
  async listSyncedEventsOfSessions(
    userId: string,
    sessionIds: string[],
  ): Promise<SyncedEventRow[]> {
    if (sessionIds.length === 0) return [];
    return db
      .select()
      .from(calendarSyncedEventsTable)
      .where(
        and(
          eq(calendarSyncedEventsTable.userId, userId),
          inArray(calendarSyncedEventsTable.sessionId, sessionIds),
        ),
      );
  },

  /** The synced rows of every session of one event (the person's own). */
  async listSyncedEventsOfEvent(
    userId: string,
    eventId: string,
  ): Promise<SyncedEventRow[]> {
    return db
      .select()
      .from(calendarSyncedEventsTable)
      .where(
        and(
          eq(calendarSyncedEventsTable.userId, userId),
          inArray(
            calendarSyncedEventsTable.sessionId,
            db
              .select({ id: sessionsTable.id })
              .from(sessionsTable)
              .where(eq(sessionsTable.eventId, eventId)),
          ),
        ),
      );
  },

  /**
   * Remembers which Google event belongs to a session. Saving again (an event that was created
   * anew after the person deleted it in Google) replaces the id and refreshes `synced_at`.
   */
  async saveSyncedEvent(input: SaveSyncedEventInput): Promise<void> {
    const now = new Date();
    await db
      .insert(calendarSyncedEventsTable)
      .values({ ...input, syncedAt: now })
      .onConflictDoUpdate({
        target: [
          calendarSyncedEventsTable.userId,
          calendarSyncedEventsTable.sessionId,
        ],
        set: {
          googleEventId: input.googleEventId,
          calendarId: input.calendarId,
          syncedAt: now,
        },
      });
  },

  /** Marks one session as no longer in Google (its event was deleted there). */
  async deleteSyncedEvent(userId: string, sessionId: string): Promise<void> {
    await db
      .delete(calendarSyncedEventsTable)
      .where(
        and(
          eq(calendarSyncedEventsTable.userId, userId),
          eq(calendarSyncedEventsTable.sessionId, sessionId),
        ),
      );
  },

  /**
   * The venue's address of each session's event, as one line ("Name, Address, City"). A session
   * of an event without a venue (online) is not in the map.
   */
  async findVenueLines(sessionIds: string[]): Promise<Map<string, string>> {
    const lines = new Map<string, string>();
    if (sessionIds.length === 0) return lines;
    const rows = await db
      .select({
        sessionId: sessionsTable.id,
        name: venuesTable.name,
        addressLine: venuesTable.addressLine,
        city: venuesTable.city,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .innerJoin(venuesTable, eq(venuesTable.id, eventsTable.venueId))
      .where(inArray(sessionsTable.id, sessionIds));
    for (const row of rows) {
      lines.set(row.sessionId, `${row.name}, ${row.addressLine}, ${row.city}`);
    }
    return lines;
  },

  /**
   * Forgets which Google events belong to the person's sessions. The events stay in Google; we
   * just stop tracking them. Used when the person disconnects.
   */
  async deleteSyncedEvents(userId: string, tx: DbTransaction): Promise<void> {
    await tx
      .delete(calendarSyncedEventsTable)
      .where(eq(calendarSyncedEventsTable.userId, userId));
  },
};

export type CalendarRepository = typeof calendarRepository;
