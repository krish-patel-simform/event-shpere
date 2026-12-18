import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../../../db/dbClient";
import {
  eventsTable,
  notificationsTable,
  usersTable,
} from "../../../db/schemas";
import type { NotificationFilter } from "../schemas/notification.schema";

/** What `db.transaction` hands to its callback: the same queries, inside the transaction. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Either the pool or a transaction: a producer can write the notification in ITS transaction. */
export type DbExecutor = typeof db | DbTransaction;

export type NewNotification = typeof notificationsTable.$inferInsert;

/**
 * One notification with the one thing the DTO needs from another table: the slug of its event
 * (for the "Open" link).
 */
export type NotificationRow = typeof notificationsTable.$inferSelect & {
  eventSlug: string | null;
};

/** A notification with who it is for, for the email worker. */
export type NotificationEmailRow = NotificationRow & {
  recipientEmail: string;
  recipientFirstName: string;
};

const t = notificationsTable;

const rowColumns = {
  ...getTableColumns(t),
  eventSlug: eventsTable.slug,
};

/** The rows of one person's list that match the tab. Always starts with the owner. */
function whereFilter(userId: string, filter: NotificationFilter): SQL {
  const owner = eq(t.userId, userId);
  if (filter === "all") return owner;
  if (filter === "unread") return and(owner, isNull(t.readAt)) as SQL;
  return and(owner, eq(t.type, filter)) as SQL;
}

/**
 * The only code that reads or writes the notifications table. Every method takes the owner's id
 * and puts it in the WHERE: there is no way to read or change another person's notification.
 */
export const notificationRepository = {
  /** Writes one notification. Pass `tx` to make it part of the caller's transaction. */
  async insert(
    values: NewNotification,
    executor: DbExecutor = db,
  ): Promise<{ id: string }> {
    const [row] = await executor
      .insert(t)
      .values(values)
      .returning({ id: t.id });
    return row;
  },

  /**
   * Writes many notifications in ONE statement (the audience of an event, a session, a poll) and
   * answers their ids, in the order given. Pass `tx` to make them part of the caller's transaction.
   * An empty list writes nothing.
   */
  async insertMany(
    values: NewNotification[],
    executor: DbExecutor = db,
  ): Promise<string[]> {
    if (values.length === 0) return [];
    const rows = await executor
      .insert(t)
      .values(values)
      .returning({ id: t.id });
    return rows.map((row) => row.id);
  },

  /**
   * One page, newest first, and how many notifications match in all. `id` breaks a tie between
   * two notifications created in the same instant, so the order (and so each page) is stable.
   */
  async findPage(
    userId: string,
    filter: NotificationFilter,
    params: { limit: number; offset: number },
  ): Promise<{ rows: NotificationRow[]; total: number }> {
    const where = whereFilter(userId, filter);
    const [rows, [totalRow]] = await Promise.all([
      db
        .select(rowColumns)
        .from(t)
        .leftJoin(eventsTable, eq(eventsTable.id, t.eventId))
        .where(where)
        .orderBy(desc(t.createdAt), desc(t.id))
        .limit(params.limit)
        .offset(params.offset),
      db.select({ value: count() }).from(t).where(where),
    ]);
    return { rows, total: totalRow.value };
  },

  /**
   * Who a notification is for, or undefined when it does not exist. For the channel workers: a
   * job holds only the notification id, so this is how a worker learns whose doorbell to ring.
   * It reads nothing else (no title, no body).
   */
  async findOwner(id: string): Promise<string | undefined> {
    const [row] = await db
      .select({ userId: t.userId })
      .from(t)
      .where(eq(t.id, id));
    return row?.userId;
  },

  /**
   * The type of each of these notifications (a map id → type); ids that do not exist are left out.
   * For the admin's dead letter list: it names WHAT failed without reading any content (no title,
   * no body). One query for the whole page.
   */
  async findTypes(
    ids: readonly string[],
  ): Promise<Map<string, NotificationRow["type"]>> {
    if (ids.length === 0) return new Map();
    const rows = await db
      .select({ id: t.id, type: t.type })
      .from(t)
      .where(inArray(t.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row.type]));
  },

  /**
   * One notification with everything the push needs to build its message (the same row the list
   * reads, with its event's slug for the link), or undefined when it does not exist. Not scoped to
   * a person on purpose: the push worker works from a notification id it was given by the server
   * and sends to that notification's own owner, never to a caller's choice.
   */
  async findForPush(id: string): Promise<NotificationRow | undefined> {
    const [row] = await db
      .select(rowColumns)
      .from(t)
      .leftJoin(eventsTable, eq(eventsTable.id, t.eventId))
      .where(eq(t.id, id));
    return row;
  },

  /**
   * Stamps `push_sent_at` once a device accepted the push. Returns whether it changed: false when
   * it was already stamped (a repeated job), so a notification is never marked twice.
   */
  async markPushSent(id: string, at: Date): Promise<boolean> {
    const rows = await db
      .update(t)
      .set({ pushSentAt: at })
      .where(and(eq(t.id, id), isNull(t.pushSentAt)))
      .returning({ id: t.id });
    return rows.length > 0;
  },

  /**
   * One notification as the email worker needs it: the same row the list reads, plus the
   * recipient's address and first name from `users`. Undefined when the notification (or its
   * account) no longer exists. Not scoped to a person on purpose, like `findForPush`: the worker
   * works from a notification id the server gave it and writes to that notification's own owner.
   * The address is for the sender only: it never goes into a job, a log or an answer.
   */
  async findForEmail(id: string): Promise<NotificationEmailRow | undefined> {
    const [row] = await db
      .select({
        ...rowColumns,
        recipientEmail: usersTable.email,
        recipientFirstName: usersTable.firstName,
      })
      .from(t)
      .innerJoin(usersTable, eq(usersTable.id, t.userId))
      .leftJoin(eventsTable, eq(eventsTable.id, t.eventId))
      .where(eq(t.id, id));
    return row;
  },

  /**
   * Stamps `email_sent_at` once the email was accepted. Returns whether it changed: false when it
   * was already stamped (a repeated job), so a notification is never marked twice.
   */
  async markEmailSent(id: string, at: Date): Promise<boolean> {
    const rows = await db
      .update(t)
      .set({ emailSentAt: at })
      .where(and(eq(t.id, id), isNull(t.emailSentAt)))
      .returning({ id: t.id });
    return rows.length > 0;
  },

  /**
   * The ids of notifications whose push was never accepted by a device, created in the window
   * [newerThan, olderThan], oldest first, for the sweeper. `types` are the types that use push.
   */
  async findUnsentPushIds(params: {
    types: readonly NotificationRow["type"][];
    newerThan: Date;
    olderThan: Date;
    limit: number;
  }): Promise<string[]> {
    if (params.types.length === 0) return [];
    const rows = await db
      .select({ id: t.id })
      .from(t)
      .where(
        and(
          isNull(t.pushSentAt),
          inArray(t.type, [...params.types]),
          gte(t.createdAt, params.newerThan),
          lte(t.createdAt, params.olderThan),
        ),
      )
      .orderBy(asc(t.createdAt))
      .limit(params.limit);
    return rows.map((row) => row.id);
  },

  /**
   * The ids of notifications whose email was never accepted, created in the window, oldest first.
   * `always` are the types that always use email; `ifUrgent` the types that email only when they
   * are marked urgent (an announcement).
   */
  async findUnsentEmailIds(params: {
    always: readonly NotificationRow["type"][];
    ifUrgent: readonly NotificationRow["type"][];
    newerThan: Date;
    olderThan: Date;
    limit: number;
  }): Promise<string[]> {
    const wanted: SQL[] = [];
    if (params.always.length > 0)
      wanted.push(inArray(t.type, [...params.always]));
    if (params.ifUrgent.length > 0) {
      wanted.push(
        and(inArray(t.type, [...params.ifUrgent]), eq(t.isUrgent, true)) as SQL,
      );
    }
    if (wanted.length === 0) return [];
    const rows = await db
      .select({ id: t.id })
      .from(t)
      .where(
        and(
          isNull(t.emailSentAt),
          or(...wanted),
          gte(t.createdAt, params.newerThan),
          lte(t.createdAt, params.olderThan),
        ),
      )
      .orderBy(asc(t.createdAt))
      .limit(params.limit);
    return rows.map((row) => row.id);
  },

  /**
   * Deletes up to `limit` notifications that were READ and were created before `cutoff`, and
   * answers how many it deleted. An unread notification is never touched. The limit keeps one
   * statement small; the caller repeats until it gets fewer than `limit`.
   */
  async deleteReadCreatedBefore(cutoff: Date, limit: number): Promise<number> {
    const oldRead = db
      .select({ id: t.id })
      .from(t)
      .where(and(isNotNull(t.readAt), lt(t.createdAt, cutoff)))
      .limit(limit);
    const rows = await db
      .delete(t)
      .where(inArray(t.id, oldRead))
      .returning({ id: t.id });
    return rows.length;
  },

  /** The newest notification of the person: where a live stream starts from. */
  async findLatestId(userId: string): Promise<string | undefined> {
    const [row] = await db
      .select({ id: t.id })
      .from(t)
      .where(eq(t.userId, userId))
      .orderBy(desc(t.createdAt), desc(t.id))
      .limit(1);
    return row?.id;
  },

  /**
   * The person's notifications created AFTER the notification `afterId`, oldest first, at most
   * `limit`. "After" is decided by Postgres from the row itself, (created_at, id), so microsecond
   * ties and JavaScript's millisecond Date never lose or repeat a row. `afterId` null = from the
   * beginning (the person had none when the stream started). An `afterId` that is not the
   * person's, or is gone, matches nothing.
   */
  async findAfter(
    userId: string,
    afterId: string | null,
    limit: number,
  ): Promise<NotificationRow[]> {
    const conditions: SQL[] = [eq(t.userId, userId)];
    if (afterId) {
      conditions.push(
        sql`(${t.createdAt}, ${t.id}) > (
          select n.created_at, n.id from notifications n
          where n.id = ${afterId} and n.user_id = ${userId}
        )`,
      );
    }
    return db
      .select(rowColumns)
      .from(t)
      .leftJoin(eventsTable, eq(eventsTable.id, t.eventId))
      .where(and(...conditions))
      .orderBy(asc(t.createdAt), asc(t.id))
      .limit(limit);
  },

  /** The unread badge: served by the small partial index on unread rows. */
  async countUnread(userId: string): Promise<number> {
    const [row] = await db
      .select({ value: count() })
      .from(t)
      .where(and(eq(t.userId, userId), isNull(t.readAt)));
    return row.value;
  },

  /** Whether the person has this notification (someone else's id is "no"). */
  async exists(userId: string, id: string): Promise<boolean> {
    const [row] = await db
      .select({ id: t.id })
      .from(t)
      .where(and(eq(t.id, id), eq(t.userId, userId)));
    return row !== undefined;
  },

  /**
   * Marks one unread notification read. Returns whether a row changed: false when it was already
   * read (its first read time is kept) or is not the person's.
   */
  async markRead(userId: string, id: string, at: Date): Promise<boolean> {
    const rows = await db
      .update(t)
      .set({ readAt: at })
      .where(and(eq(t.id, id), eq(t.userId, userId), isNull(t.readAt)))
      .returning({ id: t.id });
    return rows.length > 0;
  },

  /** Marks all the person's unread notifications read. Returns how many changed. */
  async markAllRead(userId: string, at: Date): Promise<number> {
    const rows = await db
      .update(t)
      .set({ readAt: at })
      .where(and(eq(t.userId, userId), isNull(t.readAt)))
      .returning({ id: t.id });
    return rows.length;
  },
};

export type NotificationRepository = typeof notificationRepository;
