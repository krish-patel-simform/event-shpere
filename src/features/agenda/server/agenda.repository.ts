import "server-only";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  agendaItemsTable,
  eventRegistrationsTable,
  eventsTable,
  hallsTable,
  sessionRegistrationsTable,
  sessionSpeakersTable,
  sessionsTable,
  speakersProfilesTable,
  usersTable,
} from "../../../db/schemas";

/** What `db.transaction` hands to its callback: the same queries, inside the transaction. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * One session with its event, hall, the person's own seat and registration, and its seat count:
 * everything the DTO needs. `position` and `addedAt` are set only on rows read through the agenda.
 */
export type AgendaSessionRow = {
  sessionId: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  eventStatus: "draft" | "published" | "cancelled";
  eventEndAt: Date;
  title: string;
  type: "talk" | "workshop" | "panel" | "keynote";
  mode: "in_person" | "online" | "hybrid";
  sessionStatus: "draft" | "scheduled" | "cancelled";
  startAt: Date | null;
  endAt: Date | null;
  requiresRegistration: boolean;
  hallName: string | null;
  hallCapacity: number | null;
  /** Seats taken (standing bookings). */
  bookedCount: number;
  /** The person holds a standing seat in this session. */
  myBooked: boolean;
  /** The person holds a standing ticket for the event. */
  eventRegistered: boolean;
  inAgenda: boolean;
  position: number | null;
  addedAt: Date | null;
  speakers: string[];
};

/** The session fields the add rules need, before anything is written. */
export type AgendaSessionContext = {
  sessionId: string;
  sessionStatus: "draft" | "scheduled" | "cancelled";
  startAt: Date | null;
  endAt: Date | null;
  eventStatus: "draft" | "published" | "cancelled";
  eventEndAt: Date;
  /** The person holds a standing seat in this session (which needs the event's ticket). */
  sessionBooked: boolean;
};

export type PlannableFilter = {
  /** The first moment a listed session may start. */
  from: Date;
  /** Sessions must start before this moment. */
  to: Date;
  /** Events that ended, and sessions that are over, before this moment are not listed. */
  now: Date;
  /** A search text; matches title, hall and speaker names. */
  search?: string;
  limit: number;
};

/** The columns of a session row, for one person. Their own seat, ticket and agenda are looked up. */
function sessionColumns(userId: string) {
  return {
    sessionId: sessionsTable.id,
    eventId: eventsTable.id,
    eventSlug: eventsTable.slug,
    eventTitle: eventsTable.title,
    eventStatus: eventsTable.status,
    eventEndAt: eventsTable.endAt,
    title: sessionsTable.title,
    type: sessionsTable.type,
    mode: sessionsTable.mode,
    sessionStatus: sessionsTable.status,
    startAt: sessionsTable.startAt,
    endAt: sessionsTable.endAt,
    requiresRegistration: sessionsTable.requiresRegistration,
    hallName: hallsTable.name,
    hallCapacity: hallsTable.capacity,
    bookedCount: sql<number>`(
      select count(*)::int from ${sessionRegistrationsTable}
      where ${sessionRegistrationsTable.sessionId} = ${sessionsTable.id}
        and ${sessionRegistrationsTable.status} = 'registered'
    )`,
    myBooked: sql<boolean>`exists (
      select 1 from ${sessionRegistrationsTable}
      where ${sessionRegistrationsTable.sessionId} = ${sessionsTable.id}
        and ${sessionRegistrationsTable.userId} = ${userId}
        and ${sessionRegistrationsTable.status} = 'registered'
    )`,
    eventRegistered: sql<boolean>`exists (
      select 1 from ${eventRegistrationsTable}
      where ${eventRegistrationsTable.eventId} = ${eventsTable.id}
        and ${eventRegistrationsTable.userId} = ${userId}
        and ${eventRegistrationsTable.status} = 'registered'
    )`,
  };
}

/** Speakers' display names by session id, in the order the organizer set. */
async function loadSpeakers(
  sessionIds: string[],
  executor: Pick<typeof db, "select"> = db,
): Promise<Map<string, string[]>> {
  const names = new Map<string, string[]>();
  if (sessionIds.length === 0) return names;
  const rows = await executor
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
    .orderBy(asc(sessionSpeakersTable.displayOrder), asc(usersTable.firstName));
  for (const row of rows) {
    const list = names.get(row.sessionId) ?? [];
    list.push(`${row.firstName} ${row.lastName}`.trim());
    names.set(row.sessionId, list);
  }
  return names;
}

/** Escapes the characters that mean something to LIKE, so a search for "100%" finds "100%". */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}

/**
 * The agenda order: the position (empty last), then when it was added, then the session id so the
 * order never flips between two reads. Only a clash group uses the position; the screens sort the
 * rest by time.
 */
const agendaOrder = [
  sql`${agendaItemsTable.position} asc nulls last`,
  asc(agendaItemsTable.createdAt),
  asc(agendaItemsTable.sessionId),
];

/**
 * Every query of the agenda feature. Rules live in the service; this only reads and writes. The
 * service owns the transaction (`transaction`) and passes `tx` where several steps must be one
 * unit. Every method takes the user id: nothing here can reach another person's agenda.
 */
export const agendaRepository = {
  /** Runs `work` in one database transaction: it commits when `work` returns, rolls back if it throws. */
  transaction<T>(work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(work);
  },

  /** The person's agenda sessions that start inside [from, to), in agenda order. */
  async listAgendaBetween(
    userId: string,
    from: Date,
    to: Date,
  ): Promise<AgendaSessionRow[]> {
    const rows = await db
      .select({
        ...sessionColumns(userId),
        position: agendaItemsTable.position,
        addedAt: agendaItemsTable.createdAt,
      })
      .from(agendaItemsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, agendaItemsTable.sessionId),
      )
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(
        and(
          eq(agendaItemsTable.userId, userId),
          ne(sessionsTable.status, "draft"),
          ne(eventsTable.status, "draft"),
          gte(sessionsTable.startAt, from),
          lt(sessionsTable.startAt, to),
        ),
      )
      .orderBy(...agendaOrder);
    const speakers = await loadSpeakers(rows.map((row) => row.sessionId));
    return rows.map((row) => ({
      ...row,
      inAgenda: true,
      speakers: speakers.get(row.sessionId) ?? [],
    }));
  },

  /** The person's whole agenda, in agenda order. Used to check which sessions clash. */
  async listAgenda(
    userId: string,
    tx?: DbTransaction,
  ): Promise<AgendaSessionRow[]> {
    const executor = tx ?? db;
    const rows = await executor
      .select({
        ...sessionColumns(userId),
        position: agendaItemsTable.position,
        addedAt: agendaItemsTable.createdAt,
      })
      .from(agendaItemsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, agendaItemsTable.sessionId),
      )
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(eq(agendaItemsTable.userId, userId))
      .orderBy(...agendaOrder);
    const speakers = await loadSpeakers(
      rows.map((row) => row.sessionId),
      executor,
    );
    return rows.map((row) => ({
      ...row,
      inAgenda: true,
      speakers: speakers.get(row.sessionId) ?? [],
    }));
  },

  /** One agenda row of the person, or undefined when that session is not in their agenda. */
  async findAgendaItem(
    userId: string,
    sessionId: string,
  ): Promise<AgendaSessionRow | undefined> {
    const rows = await db
      .select({
        ...sessionColumns(userId),
        position: agendaItemsTable.position,
        addedAt: agendaItemsTable.createdAt,
      })
      .from(agendaItemsTable)
      .innerJoin(
        sessionsTable,
        eq(sessionsTable.id, agendaItemsTable.sessionId),
      )
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(
        and(
          eq(agendaItemsTable.userId, userId),
          eq(agendaItemsTable.sessionId, sessionId),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (!row) return undefined;
    const speakers = await loadSpeakers([row.sessionId]);
    return { ...row, inAgenda: true, speakers: speakers.get(sessionId) ?? [] };
  },

  /** The session and its event, as the add rules need them; undefined when there is no such session. */
  async findSessionContext(
    userId: string,
    sessionId: string,
  ): Promise<AgendaSessionContext | undefined> {
    const rows = await db
      .select({
        sessionId: sessionsTable.id,
        sessionStatus: sessionsTable.status,
        startAt: sessionsTable.startAt,
        endAt: sessionsTable.endAt,
        eventStatus: eventsTable.status,
        eventEndAt: eventsTable.endAt,
        sessionBooked: sql<boolean>`exists (
          select 1 from ${sessionRegistrationsTable}
          where ${sessionRegistrationsTable.sessionId} = ${sessionsTable.id}
            and ${sessionRegistrationsTable.userId} = ${userId}
            and ${sessionRegistrationsTable.status} = 'registered'
        )`,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .where(eq(sessionsTable.id, sessionId))
      .limit(1);
    return rows[0];
  },

  /**
   * Puts a session in the person's agenda. True when a row was added, false when it was already
   * there (the same pair twice, even from two clicks at once, is one row).
   */
  async insertItem(userId: string, sessionId: string): Promise<boolean> {
    const rows = await db
      .insert(agendaItemsTable)
      .values({ userId, sessionId })
      .onConflictDoNothing()
      .returning({ sessionId: agendaItemsTable.sessionId });
    return rows.length > 0;
  },

  /**
   * Takes a session out of the person's agenda. True when a row was removed. Pass `tx` to do it
   * inside the caller's transaction (a seat cancel drops the row together with the seat).
   */
  async deleteItem(
    userId: string,
    sessionId: string,
    tx?: DbTransaction,
  ): Promise<boolean> {
    const rows = await (tx ?? db)
      .delete(agendaItemsTable)
      .where(
        and(
          eq(agendaItemsTable.userId, userId),
          eq(agendaItemsTable.sessionId, sessionId),
        ),
      )
      .returning({ sessionId: agendaItemsTable.sessionId });
    return rows.length > 0;
  },

  /**
   * Takes every session of one event out of the person's agenda, inside the caller's transaction
   * (cancelling the ticket cancels every seat of the event, so none of its sessions can stay
   * planned). Returns how many rows went.
   */
  async deleteItemsOfEvent(
    userId: string,
    eventId: string,
    tx: DbTransaction,
  ): Promise<number> {
    const rows = await tx
      .delete(agendaItemsTable)
      .where(
        and(
          eq(agendaItemsTable.userId, userId),
          inArray(
            agendaItemsTable.sessionId,
            tx
              .select({ id: sessionsTable.id })
              .from(sessionsTable)
              .where(eq(sessionsTable.eventId, eventId)),
          ),
        ),
      )
      .returning({ sessionId: agendaItemsTable.sessionId });
    return rows.length;
  },

  /**
   * The person's agenda rows, locked until the transaction ends. Two reorders of one person wait
   * for each other, so the clash check and the new positions cannot be made from different
   * pictures of the agenda.
   */
  async lockAgenda(userId: string, tx: DbTransaction): Promise<void> {
    await tx
      .select({ sessionId: agendaItemsTable.sessionId })
      .from(agendaItemsTable)
      .where(eq(agendaItemsTable.userId, userId))
      .for("update");
  },

  /**
   * Gives the sessions positions 1..n in the order given, in ONE statement (all of them change or
   * none does). `updated_at` is refreshed by the column's own rule.
   */
  async setPositions(
    userId: string,
    sessionIds: readonly string[],
    tx: DbTransaction,
  ): Promise<void> {
    const cases = sessionIds.map(
      (id, index) => sql`when ${id}::uuid then ${index + 1}::int`,
    );
    await tx
      .update(agendaItemsTable)
      .set({
        position: sql`case ${agendaItemsTable.sessionId} ${sql.join(cases, sql` `)} end`,
      })
      .where(
        and(
          eq(agendaItemsTable.userId, userId),
          inArray(agendaItemsTable.sessionId, [...sessionIds]),
        ),
      );
  },

  /**
   * The sessions the person can still look at to plan: every session of the events they hold a
   * standing ticket for, published and not over; scheduled (or cancelled, so they can be shown as
   * cancelled) and not over, starting inside the window. Each says the person's own seat
   * (`myBooked`) and whether it is already in the agenda: a seat must be booked before the
   * session can be added (the service checks it on every change).
   */
  async listPlannable(
    userId: string,
    filter: PlannableFilter,
  ): Promise<AgendaSessionRow[]> {
    const pattern = filter.search ? likePattern(filter.search) : undefined;
    const speakerMatches = pattern
      ? sql`exists (
          select 1 from ${sessionSpeakersTable}
          inner join ${speakersProfilesTable}
            on ${speakersProfilesTable.id} = ${sessionSpeakersTable.speakerId}
          inner join ${usersTable}
            on ${usersTable.id} = ${speakersProfilesTable.userId}
          where ${sessionSpeakersTable.sessionId} = ${sessionsTable.id}
            and (${usersTable.firstName} || ' ' || ${usersTable.lastName}) ilike ${pattern}
        )`
      : undefined;

    const rows = await db
      .select({
        ...sessionColumns(userId),
        inAgenda: sql<boolean>`exists (
          select 1 from ${agendaItemsTable}
          where ${agendaItemsTable.sessionId} = ${sessionsTable.id}
            and ${agendaItemsTable.userId} = ${userId}
        )`,
      })
      .from(sessionsTable)
      .innerJoin(eventsTable, eq(eventsTable.id, sessionsTable.eventId))
      .leftJoin(hallsTable, eq(hallsTable.id, sessionsTable.hallId))
      .where(
        and(
          eq(eventsTable.status, "published"),
          gt(eventsTable.endAt, filter.now),
          exists(
            db
              .select({ one: sql`1` })
              .from(eventRegistrationsTable)
              .where(
                and(
                  eq(eventRegistrationsTable.eventId, eventsTable.id),
                  eq(eventRegistrationsTable.userId, userId),
                  eq(eventRegistrationsTable.status, "registered"),
                ),
              ),
          ),
          inArray(sessionsTable.status, ["scheduled", "cancelled"]),
          gt(sessionsTable.endAt, filter.now),
          gte(sessionsTable.startAt, filter.from),
          lt(sessionsTable.startAt, filter.to),
          pattern
            ? or(
                ilike(sessionsTable.title, pattern),
                ilike(hallsTable.name, pattern),
                speakerMatches,
              )
            : undefined,
        ),
      )
      .orderBy(
        asc(sessionsTable.startAt),
        asc(sessionsTable.endAt),
        asc(sessionsTable.title),
        asc(sessionsTable.id),
      )
      .limit(filter.limit);

    const speakers = await loadSpeakers(rows.map((row) => row.sessionId));
    return rows.map((row) => ({
      ...row,
      position: null,
      addedAt: null,
      speakers: speakers.get(row.sessionId) ?? [],
    }));
  },
};

export type AgendaRepository = typeof agendaRepository;
