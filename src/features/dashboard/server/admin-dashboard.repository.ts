import "server-only";
import {
  and,
  asc,
  count,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  ne,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../../../db/dbClient";
import {
  eventRegistrationsTable,
  eventsTable,
  organizerProfilesTable,
  rolesTable,
  userRolesTable,
  usersTable,
  venuesTable,
} from "../../../db/schemas";

/** A waiting organizer as the database gives it: dates are Dates, the email check is a date. */
export type PendingOrganizerRow = {
  /** organizer_profiles.id */
  id: string;
  organizerFirstName: string;
  organizerLastName: string;
  email: string;
  emailVerifiedAt: Date | null;
  organizationName: string;
  organizationWebsite: string | null;
  appliedAt: Date;
};

/** An upcoming event with its venue, organizer and registration count. */
export type UpcomingEventRow = {
  id: string;
  slug: string;
  title: string;
  /** Never "cancelled": the query leaves those out. */
  status: "draft" | "published";
  startAt: Date;
  endAt: Date;
  timezone: string;
  venueName: string | null;
  venueCity: string | null;
  /** organizer_profiles.id */
  organizerId: string;
  organizerName: string;
  capacity: number | null;
  registered: number;
};

// Waiting = neither decision yet. A rejected applicant is not in the queue (the same rule as the
// organizers list with ?verification=pending).
const waiting = and(
  isNull(organizerProfilesTable.verifiedAt),
  isNull(organizerProfilesTable.rejectedAt),
);

// `count(*) filter (where ...)` counts several things in ONE scan of a table, so each table is
// read once however many KPIs it feeds. ::int because Postgres gives count() as a bigint, which
// node-postgres would hand back as a string.
const countWhere = (condition: SQL | undefined) =>
  sql<number>`(count(*) filter (where ${condition ?? sql`true`}))::int`;

/**
 * The Monday (UTC) of the week a timestamp falls in, as "yyyy-mm-dd". The same expression is used
 * in SELECT and GROUP BY, so Postgres sees one value per week.
 */
const weekOf = (column: PgColumn) =>
  sql<string>`to_char(date_trunc('week', ${column} at time zone 'UTC'), 'YYYY-MM-DD')`;

export const adminDashboardRepository = {
  //* The KPI cards. Four small queries, one per table, that the service sends together
  //* (Promise.all). Each takes the clock as an argument, so a test controls "now".

  /** Every account, the ones created since `since`, and the suspended ones. One scan of users. */
  async countUsers(
    since: Date,
  ): Promise<{ total: number; newSince: number; suspended: number }> {
    const [row] = await db
      .select({
        total: sql<number>`count(*)::int`,
        newSince: countWhere(gte(usersTable.createdAt, since)),
        suspended: countWhere(eq(usersTable.status, "suspended")),
      })
      .from(usersTable);
    return row ?? { total: 0, newSince: 0, suspended: 0 };
  },

  /** Approved organizers and applications still waiting (neither approved nor rejected). */
  async countOrganizers(): Promise<{ approved: number; pending: number }> {
    const [row] = await db
      .select({
        approved: countWhere(isNotNull(organizerProfilesTable.verifiedAt)),
        pending: countWhere(waiting),
      })
      .from(organizerProfilesTable);
    return row ?? { approved: 0, pending: 0 };
  },

  /**
   * Published events that are not over yet (`end_at >= now`: a published event whose end has
   * passed is "completed", not published) and drafts. A cancelled event is neither.
   */
  async countEvents(now: Date): Promise<{ published: number; draft: number }> {
    const [row] = await db
      .select({
        published: countWhere(
          and(eq(eventsTable.status, "published"), gte(eventsTable.endAt, now)),
        ),
        draft: countWhere(eq(eventsTable.status, "draft")),
      })
      .from(eventsTable);
    return row ?? { published: 0, draft: 0 };
  },

  /**
   * Registrations that are still on, made in two periods of the same length: from `periodStart`
   * on, and from `previousStart` up to `periodStart` (the one before). The WHERE keeps the scan
   * to those two periods, so it never reads the whole table.
   */
  async countRegistrations(
    periodStart: Date,
    previousStart: Date,
  ): Promise<{ current: number; previous: number }> {
    const [row] = await db
      .select({
        current: countWhere(
          gte(eventRegistrationsTable.registeredAt, periodStart),
        ),
        previous: countWhere(
          lt(eventRegistrationsTable.registeredAt, periodStart),
        ),
      })
      .from(eventRegistrationsTable)
      .where(
        and(
          eq(eventRegistrationsTable.status, "registered"),
          gte(eventRegistrationsTable.registeredAt, previousStart),
        ),
      );
    return row ?? { current: 0, previous: 0 };
  },

  //* The charts and breakdowns. Four small queries the service sends together (Promise.all).

  /**
   * Accounts with the attendee role created since `since`, counted per week. A week with no
   * sign-up has no row (the service fills it with zeros). `date_trunc('week', …)` starts the
   * week on Monday, in UTC (the column is a timestamptz, so `at time zone 'UTC'` pins the zone
   * and the answer never depends on the database's own setting).
   */
  async countAttendeeSignupsByWeek(
    since: Date,
  ): Promise<{ weekStart: string; total: number }[]> {
    const week = weekOf(usersTable.createdAt);
    return db
      .select({ weekStart: week, total: sql<number>`count(*)::int` })
      .from(usersTable)
      .innerJoin(userRolesTable, eq(userRolesTable.userId, usersTable.id))
      .innerJoin(rolesTable, eq(rolesTable.id, userRolesTable.roleId))
      .where(and(eq(rolesTable.role, "user"), gte(usersTable.createdAt, since)))
      .groupBy(week);
  },

  /** Organizer applications received since `since`, counted per week (a week with none has no row). */
  async countOrganizerApplicationsByWeek(
    since: Date,
  ): Promise<{ weekStart: string; total: number }[]> {
    const week = weekOf(organizerProfilesTable.createdAt);
    return db
      .select({ weekStart: week, total: sql<number>`count(*)::int` })
      .from(organizerProfilesTable)
      .where(gte(organizerProfilesTable.createdAt, since))
      .groupBy(week);
  },

  /**
   * Every event by the status the admin sees, in one scan. "Completed" is a published event
   * that is over (`end_at < now`), "published" one that is not: together they are the stored
   * `published` status, so no event is counted twice or missed.
   */
  async countEventsByStatus(now: Date): Promise<{
    published: number;
    draft: number;
    completed: number;
    cancelled: number;
  }> {
    const [row] = await db
      .select({
        published: countWhere(
          and(eq(eventsTable.status, "published"), gte(eventsTable.endAt, now)),
        ),
        draft: countWhere(eq(eventsTable.status, "draft")),
        completed: countWhere(
          and(eq(eventsTable.status, "published"), lt(eventsTable.endAt, now)),
        ),
        cancelled: countWhere(eq(eventsTable.status, "cancelled")),
      })
      .from(eventsTable);
    return row ?? { published: 0, draft: 0, completed: 0, cancelled: 0 };
  },

  /** How many accounts hold each role (a role nobody holds has no row: the service adds zeros). */
  async countAccountsByRole(): Promise<
    { role: (typeof rolesTable.$inferSelect)["role"]; total: number }[]
  > {
    return db
      .select({ role: rolesTable.role, total: sql<number>`count(*)::int` })
      .from(userRolesTable)
      .innerJoin(rolesTable, eq(rolesTable.id, userRolesTable.roleId))
      .groupBy(rolesTable.role);
  },

  /**
   * The oldest `limit` applications waiting for an admin, and how many are waiting in all. The
   * two queries do not depend on each other, so they run together. The total ignores the limit:
   * it is what "View all N" shows.
   */
  async listPendingOrganizers(
    limit: number,
  ): Promise<{ rows: PendingOrganizerRow[]; total: number }> {
    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: organizerProfilesTable.id,
          organizerFirstName: usersTable.firstName,
          organizerLastName: usersTable.lastName,
          email: usersTable.email,
          emailVerifiedAt: usersTable.emailVerifiedAt,
          organizationName: organizerProfilesTable.organizationName,
          organizationWebsite: organizerProfilesTable.organizationWebsite,
          appliedAt: organizerProfilesTable.createdAt,
        })
        .from(organizerProfilesTable)
        .innerJoin(usersTable, eq(usersTable.id, organizerProfilesTable.userId))
        .where(waiting)
        // Longest waiting first; id breaks ties so the order never flips between two calls.
        .orderBy(
          asc(organizerProfilesTable.createdAt),
          asc(organizerProfilesTable.id),
        )
        .limit(limit),
      db.select({ total: count() }).from(organizerProfilesTable).where(waiting),
    ]);
    return { rows, total };
  },

  /**
   * The next `limit` events that are not over yet (`end_at >= now`) and not cancelled, soonest
   * start first. That leaves drafts and published events: "completed" is a published event
   * whose end has passed. An event that has started but not ended counts as upcoming, so an admin
   * still sees the one running today.
   *
   * `registered` is a correlated sub-select: Postgres counts it for the few rows that survive
   * the LIMIT, not for every event (a grouped join would count every event's registrations
   * first). It counts the same rows as the organizer's event list (`status = 'registered'`).
   */
  async listUpcomingEvents(
    now: Date,
    limit: number,
  ): Promise<UpcomingEventRow[]> {
    const registered = sql<number>`(
      select count(*)::int
      from ${eventRegistrationsTable}
      where ${eventRegistrationsTable.eventId} = ${eventsTable.id}
        and ${eventRegistrationsTable.status} = 'registered'
    )`;

    const rows = await db
      .select({
        id: eventsTable.id,
        slug: eventsTable.slug,
        title: eventsTable.title,
        status: eventsTable.status,
        startAt: eventsTable.startAt,
        endAt: eventsTable.endAt,
        timezone: eventsTable.timezone,
        venueName: venuesTable.name,
        venueCity: venuesTable.city,
        organizerId: eventsTable.organizerId,
        organizerName: organizerProfilesTable.organizationName,
        capacity: eventsTable.capacity,
        registered,
      })
      .from(eventsTable)
      // Every event has an owner (organizer_id is NOT NULL): an inner join.
      .innerJoin(
        organizerProfilesTable,
        eq(organizerProfilesTable.id, eventsTable.organizerId),
      )
      // LEFT join: a draft without a venue, or an online event, must stay in the list.
      .leftJoin(venuesTable, eq(venuesTable.id, eventsTable.venueId))
      .where(
        and(ne(eventsTable.status, "cancelled"), gte(eventsTable.endAt, now)),
      )
      .orderBy(asc(eventsTable.startAt), asc(eventsTable.id))
      .limit(limit);

    // The query leaves cancelled events out, but TypeScript still sees the whole enum.
    return rows.flatMap((row) =>
      row.status === "cancelled" ? [] : [{ ...row, status: row.status }],
    );
  },
};

export type AdminDashboardRepository = typeof adminDashboardRepository;
