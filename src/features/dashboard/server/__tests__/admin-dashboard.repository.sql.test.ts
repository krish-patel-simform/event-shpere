import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with no rows. We read the SQL Drizzle builds (who is "waiting", what is "upcoming",
// the order, the limit); what the rows contain is the database's job.

type Statement = { text: string; values: unknown[] };
const statements: Statement[] = [];

jest.mock("server-only", () => ({}));
jest.mock("../../../../db/dbClient", () => {
  const fake = {
    query: async (
      config: { text: string; values?: unknown[] } | string,
      params?: unknown[],
    ) => {
      const text = typeof config === "string" ? config : config.text;
      const values =
        params ?? (typeof config === "string" ? [] : (config.values ?? []));
      statements.push({ text, values });
      // Drizzle reads each row as an array (one value per selected column). A count statement
      // answers one row of zeros (three is the most columns any of them selects); a list
      // statement (with a LIMIT) answers no rows.
      const isCount =
        /count\(\*\)/.test(text) &&
        !/limit/.test(text) &&
        !/group by/.test(text);
      return isCount
        ? { rows: [[0, 0, 0]], rowCount: 1, fields: [] }
        : { rows: [], rowCount: 0, fields: [] };
    },
  };
  return { db: drizzle({ client: fake as never, schema }) };
});

import { adminDashboardRepository } from "../admin-dashboard.repository";

const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("the KPI counts", () => {
  const NOW = new Date("2026-12-14T10:00:00Z");
  const START = new Date("2026-11-14T10:00:00Z");
  const PREVIOUS = new Date("2026-10-15T10:00:00Z");

  it("countUsers reads the users table once, counting all, the new and the suspended", async () => {
    const result = await adminDashboardRepository.countUsers(START);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "users"');
    expect(text).toContain("count(*)::int");
    expect(text).toContain('filter (where "users"."created_at" >= $');
    expect(text).toContain('filter (where "users"."status" = $');
    expect(statements[0].values).toContain(START.toISOString());
    expect(statements[0].values).toContain("suspended");
    // No row came back from the fake driver: the answer falls back to zeros, never undefined.
    expect(result).toEqual({ total: 0, newSince: 0, suspended: 0 });
  });

  it("countOrganizers reads the profiles once: approved, and waiting (no decision yet)", async () => {
    const result = await adminDashboardRepository.countOrganizers();

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "organizer_profiles"');
    expect(text).toContain(
      'filter (where "organizer_profiles"."verified_at" is not null)',
    );
    expect(text).toContain(
      'filter (where ("organizer_profiles"."verified_at" is null and "organizer_profiles"."rejected_at" is null))',
    );
    expect(result).toEqual({ approved: 0, pending: 0 });
  });

  it("countEvents counts published events that are not over, and drafts; cancelled are neither", async () => {
    const result = await adminDashboardRepository.countEvents(NOW);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "events"');
    expect(text).toContain(
      'filter (where ("events"."status" = $1 and "events"."end_at" >= $2))',
    );
    expect(text).toContain('filter (where "events"."status" = $3)');
    expect(statements[0].values).toEqual([
      "published",
      NOW.toISOString(),
      "draft",
    ]);
    expect(result).toEqual({ published: 0, draft: 0 });
  });

  it("countRegistrations counts only registered seats of the two periods, in one scan", async () => {
    const result = await adminDashboardRepository.countRegistrations(
      START,
      PREVIOUS,
    );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "event_registrations"');
    // The WHERE keeps the scan to the two periods and to registrations that are still on.
    expect(text).toContain('"event_registrations"."status" = $');
    expect(text).toContain('"event_registrations"."registered_at" >= $');
    expect(text).toContain('"event_registrations"."registered_at" < $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        "registered",
        START.toISOString(),
        PREVIOUS.toISOString(),
      ]),
    );
    expect(result).toEqual({ current: 0, previous: 0 });
  });
});

describe("the chart counts", () => {
  const NOW = new Date("2026-12-14T10:00:00Z");
  const SINCE = new Date("2026-10-26T00:00:00Z");
  const WEEK =
    "to_char(date_trunc('week', \"users\".\"created_at\" at time zone 'UTC'), 'YYYY-MM-DD')";

  it("countAttendeeSignupsByWeek groups attendees by the Monday (UTC) of their sign-up week", async () => {
    const result =
      await adminDashboardRepository.countAttendeeSignupsByWeek(SINCE);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    // The same expression in SELECT and GROUP BY: one value per week.
    expect(text).toContain(`select ${WEEK}`);
    expect(text).toContain(`group by ${WEEK}`);
    expect(text).toContain('inner join "user_roles"');
    expect(text).toContain('inner join "roles"');
    expect(text).toContain('"roles"."role" = $1');
    expect(text).toContain('"users"."created_at" >= $2');
    expect(statements[0].values).toEqual(["user", SINCE.toISOString()]);
    expect(result).toEqual([]);
  });

  it("countOrganizerApplicationsByWeek groups the applications received since the first week", async () => {
    const result =
      await adminDashboardRepository.countOrganizerApplicationsByWeek(SINCE);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    // With one table (no join) Drizzle writes the column without its table name in the SELECT
    // and with it in the GROUP BY. Postgres resolves both to the same column, so it is one group
    // expression either way.
    const week = WEEK.replace('"users".', '"organizer_profiles".');
    expect(text).toContain(
      `select ${WEEK.replace('"users".', "")}, count(*)::int from "organizer_profiles"`,
    );
    expect(text).toContain(`group by ${week}`);
    expect(text).toContain('from "organizer_profiles"');
    expect(text).toContain('"organizer_profiles"."created_at" >= $1');
    expect(statements[0].values).toEqual([SINCE.toISOString()]);
    expect(result).toEqual([]);
  });

  it("countEventsByStatus counts all four statuses in one scan; completed is a published event that is over", async () => {
    const result = await adminDashboardRepository.countEventsByStatus(NOW);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "events"');
    expect(text).toContain(
      'filter (where ("events"."status" = $1 and "events"."end_at" >= $2))',
    );
    expect(text).toContain('filter (where "events"."status" = $3)');
    expect(text).toContain(
      'filter (where ("events"."status" = $4 and "events"."end_at" < $5))',
    );
    expect(text).toContain('filter (where "events"."status" = $6)');
    expect(statements[0].values).toEqual([
      "published",
      NOW.toISOString(),
      "draft",
      "published",
      NOW.toISOString(),
      "cancelled",
    ]);
    expect(result).toBeDefined();
  });

  it("countAccountsByRole counts the role rows per role name", async () => {
    const result = await adminDashboardRepository.countAccountsByRole();

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "user_roles"');
    expect(text).toContain(
      'inner join "roles" on "roles"."id" = "user_roles"."role_id"',
    );
    expect(text).toContain('group by "roles"."role"');
    expect(result).toEqual([]);
  });
});

describe("adminDashboardRepository.listPendingOrganizers", () => {
  it("sends two read statements: the page and the total", async () => {
    const result = await adminDashboardRepository.listPendingOrganizers(5);

    expect(statements).toHaveLength(2);
    expect(statements.every((s) => /^select /.test(s.text.trim()))).toBe(true);
    expect(result).toEqual({ rows: [], total: 0 });
  });

  it("keeps only organizers with no decision yet, in both statements", async () => {
    await adminDashboardRepository.listPendingOrganizers(5);

    for (const statement of statements) {
      const text = statement.text.replace(/\s+/g, " ");
      expect(text).toContain('"organizer_profiles"."verified_at" is null');
      expect(text).toContain('"organizer_profiles"."rejected_at" is null');
    }
  });

  it("orders the longest waiting first, id as the tie-break, and binds the limit", async () => {
    await adminDashboardRepository.listPendingOrganizers(5);

    const page = statements.find((s) => /limit/.test(s.text));
    expect(page).toBeDefined();
    expect(page?.text.replace(/\s+/g, " ")).toMatch(
      /order by "organizer_profiles"\."created_at" asc, "organizer_profiles"\."id" asc limit \$\d/,
    );
    expect(page?.values).toContain(5);
  });

  it("does not select a password hash or a token", async () => {
    await adminDashboardRepository.listPendingOrganizers(5);

    for (const statement of statements) {
      expect(statement.text).not.toContain("password_hash");
      expect(statement.text).not.toContain("token");
    }
  });
});

describe("adminDashboardRepository.listUpcomingEvents", () => {
  const NOW = new Date("2026-12-14T10:00:00Z");

  it("sends one read statement", async () => {
    const rows = await adminDashboardRepository.listUpcomingEvents(NOW, 5);

    expect(statements).toHaveLength(1);
    expect(sqlOf(0)).toMatch(/^select /);
    expect(rows).toEqual([]);
  });

  it("leaves out cancelled events and events that are over", async () => {
    await adminDashboardRepository.listUpcomingEvents(NOW, 5);

    const text = sqlOf(0);
    expect(text).toContain('"events"."status" <> $');
    expect(text).toContain('"events"."end_at" >= $');
    expect(statements[0].values).toContain("cancelled");
    expect(statements[0].values).toContain(NOW.toISOString());
  });

  it("orders by the soonest start, id as the tie-break, and binds the limit", async () => {
    await adminDashboardRepository.listUpcomingEvents(NOW, 5);

    expect(sqlOf(0)).toMatch(
      /order by "events"\."start_at" asc, "events"\."id" asc limit \$\d/,
    );
    expect(statements[0].values).toContain(5);
  });

  it("keeps a draft with no venue: the venue is a LEFT join", async () => {
    await adminDashboardRepository.listUpcomingEvents(NOW, 5);

    expect(sqlOf(0)).toContain('left join "venues"');
  });

  it("counts only registered seats, in a sub-select for the page's rows", async () => {
    await adminDashboardRepository.listUpcomingEvents(NOW, 5);

    const text = sqlOf(0);
    expect(text).toContain("select count(*)::int from");
    expect(text).toContain('"event_registrations"."event_id" = "events"."id"');
    expect(text).toContain('"event_registrations"."status" = \'registered\'');
  });
});
