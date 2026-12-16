import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with no rows (or one row of zeros for a plain count). We read the SQL Drizzle builds:
// above all that EVERY query is limited to the organizer's own events, plus the filters, the order
// and the limit. What the rows contain is the database's job.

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
      // Drizzle reads each row as an array. An aggregate without GROUP BY or LIMIT answers one
      // row of zeros; a list or a grouped query answers no rows.
      const isAggregate =
        /count\(\*\)|sum\(/.test(text) &&
        !/limit/.test(text) &&
        !/group by/.test(text);
      return isAggregate
        ? { rows: [[0, 0, 0]], rowCount: 1, fields: [] }
        : { rows: [], rowCount: 0, fields: [] };
    },
  };
  return { db: drizzle({ client: fake as never, schema }) };
});

import { organizerDashboardRepository } from "../organizer-dashboard.repository";

const ORGANIZER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = new Date("2026-12-14T10:00:00Z");
const SINCE = new Date("2026-11-17T00:00:00Z");
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("every query is limited to the organizer's own events", () => {
  it.each([
    [
      "countEventsByStatus",
      () => organizerDashboardRepository.countEventsByStatus(ORGANIZER, NOW),
    ],
    [
      "countRegistrations",
      () => organizerDashboardRepository.countRegistrations(ORGANIZER, SINCE),
    ],
    ["sumSeats", () => organizerDashboardRepository.sumSeats(ORGANIZER, NOW)],
    [
      "countRegistrationsByDay",
      () =>
        organizerDashboardRepository.countRegistrationsByDay(ORGANIZER, SINCE),
    ],
    [
      "listTopEventsByRegistrations",
      () =>
        organizerDashboardRepository.listTopEventsByRegistrations(ORGANIZER, 5),
    ],
  ])(
    "%s binds the organizer id in a WHERE on events.organizer_id",
    async (_name, run) => {
      await run();

      expect(statements.length).toBeGreaterThan(0);
      const owning = statements.filter((s) =>
        s.text.includes('"events"."organizer_id" = $'),
      );
      expect(owning.length).toBeGreaterThan(0);
      for (const statement of owning) {
        expect(statement.values).toContain(ORGANIZER);
      }
      // The id is a bound parameter, never pasted into the SQL text.
      for (const statement of statements) {
        expect(statement.text).not.toContain(ORGANIZER);
      }
    },
  );
});

describe("organizerDashboardRepository.countEventsByStatus", () => {
  it("counts published (not over), drafts and completed (published and over) in one scan", async () => {
    const result = await organizerDashboardRepository.countEventsByStatus(
      ORGANIZER,
      NOW,
    );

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
    expect(statements[0].values).toEqual([
      "published",
      NOW.toISOString(),
      "draft",
      "published",
      NOW.toISOString(),
      ORGANIZER,
    ]);
    expect(result).toEqual({ published: 0, draft: 0, completed: 0 });
  });
});

describe("organizerDashboardRepository.countRegistrations", () => {
  it("counts registrations that are still on, and those since the week start", async () => {
    const result = await organizerDashboardRepository.countRegistrations(
      ORGANIZER,
      SINCE,
    );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "event_registrations"');
    expect(text).toContain(
      'inner join "events" on "events"."id" = "event_registrations"."event_id"',
    );
    expect(text).toContain('"event_registrations"."status" = $');
    expect(text).toContain(
      'filter (where "event_registrations"."registered_at" >= $1)',
    );
    expect(statements[0].values).toEqual(
      expect.arrayContaining([SINCE.toISOString(), ORGANIZER, "registered"]),
    );
    expect(result).toEqual({ total: 0, thisWeek: 0 });
  });
});

describe("organizerDashboardRepository.sumSeats", () => {
  it("sums the seats of published events that are not over and have a limit; only standard tickets take a seat", async () => {
    const result = await organizerDashboardRepository.sumSeats(ORGANIZER, NOW);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('"events"."status" = $');
    expect(text).toContain('"events"."end_at" >= $');
    expect(text).toContain('"events"."capacity" is not null');
    expect(text).toContain(
      '"event_registrations"."ticket_kind" = \'standard\'',
    );
    expect(text).toContain('"event_registrations"."status" = \'registered\'');
    expect(statements[0].values).toEqual(
      expect.arrayContaining(["published", NOW.toISOString(), ORGANIZER]),
    );
    expect(result).toEqual({ taken: 0, capacity: 0 });
  });
});

describe("organizerDashboardRepository.countRegistrationsByDay", () => {
  const DAY =
    "to_char(date_trunc('day', \"event_registrations\".\"registered_at\" at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')";

  it("groups registrations that are still on by their IST day, from the start of the earlier period", async () => {
    const result = await organizerDashboardRepository.countRegistrationsByDay(
      ORGANIZER,
      SINCE,
    );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    // The same expression in SELECT and GROUP BY: one value per day.
    expect(text).toContain(`select ${DAY}`);
    expect(text).toContain(`group by ${DAY}`);
    expect(text).toContain('"event_registrations"."registered_at" >= $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([SINCE.toISOString(), ORGANIZER, "registered"]),
    );
    expect(result).toEqual([]);
  });
});

describe("organizerDashboardRepository.listTopEventsByRegistrations", () => {
  it("ranks by registrations (most first), ties by the later start and the id, and binds the limit", async () => {
    const rows =
      await organizerDashboardRepository.listTopEventsByRegistrations(
        ORGANIZER,
        5,
      );

    expect(statements).toHaveLength(1);
    expect(sqlOf(0)).toMatch(
      /order by coalesce\("registered_count", 0\) desc, "events"\."start_at" desc, "events"\."id" desc limit \$\d+/,
    );
    expect(statements[0].values).toContain(5);
    expect(rows).toEqual([]);
  });

  it("counts only registrations that are still on, and only for the organizer's events", async () => {
    await organizerDashboardRepository.listTopEventsByRegistrations(
      ORGANIZER,
      5,
    );

    const text = sqlOf(0);
    // The grouped sub-query is joined to events and filtered by the owner before it groups.
    expect(text).toContain('group by "event_registrations"."event_id"');
    expect(text).toContain('"event_registrations"."status" = $');
    expect(statements[0].values.filter((v) => v === ORGANIZER).length).toBe(2);
  });

  it("keeps a draft without a venue and an event nobody registered for: both are LEFT joins", async () => {
    await organizerDashboardRepository.listTopEventsByRegistrations(
      ORGANIZER,
      5,
    );

    const text = sqlOf(0);
    expect(text).toContain('left join "venues"');
    expect(text).toContain("left join (select");
  });

  it("counts the sessions of each event in a sub-select", async () => {
    await organizerDashboardRepository.listTopEventsByRegistrations(
      ORGANIZER,
      5,
    );

    expect(sqlOf(0)).toContain(
      'select count(*)::int from "sessions" where "sessions"."event_id" = "events"."id"',
    );
  });
});
