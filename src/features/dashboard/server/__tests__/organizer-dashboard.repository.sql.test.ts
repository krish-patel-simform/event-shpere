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

//* The analytics widgets. The SQL text is all a fake driver can show: what the rows contain is
// the database's job (review finding: a real-Postgres test is still to be added).
const FROM = new Date("2026-11-30T18:30:00Z");
const TO = new Date("2026-12-14T18:30:00Z");

describe("organizerDashboardRepository.sumTicketSalesByDay", () => {
  // One table, so Drizzle writes the column bare in SELECT ("paid_at") and qualified in GROUP BY
  // ("payments"."paid_at"): Postgres reads both as the same column.
  const DAY_SELECT =
    "to_char(date_trunc('day', \"paid_at\" at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')";
  const DAY_GROUP =
    "to_char(date_trunc('day', \"payments\".\"paid_at\" at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')";

  it("groups the organizer's paid event tickets by IST day, in the range only", async () => {
    await organizerDashboardRepository.sumTicketSalesByDay(ORGANIZER, FROM, TO);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain(`select ${DAY_SELECT}`);
    expect(text).toContain(`group by ${DAY_GROUP}`);
    // The organizer, the kind and both ends of the range: the end is excluded (<).
    expect(text).toContain('"payments"."organizer_id" = $');
    expect(text).toContain('"payments"."kind" = $');
    expect(text).toContain('"payments"."paid_at" >= $');
    expect(text).toContain('"payments"."paid_at" < $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        ORGANIZER,
        "event_ticket",
        FROM.toISOString(),
        TO.toISOString(),
      ]),
    );
  });

  it("adds up the ticket price, not the total (the platform fee is not the organizer's)", async () => {
    await organizerDashboardRepository.sumTicketSalesByDay(ORGANIZER, FROM, TO);

    const text = sqlOf(0);
    expect(text).toContain('sum("item_amount")');
    expect(text).not.toContain("total_amount");
  });
});

describe("organizerDashboardRepository.countAttendanceByEvent", () => {
  const NOW_AT = new Date("2026-12-14T10:00:00Z");

  it("is limited to the organizer's own published events that started in the range and have begun", async () => {
    await organizerDashboardRepository.countAttendanceByEvent(
      ORGANIZER,
      FROM,
      TO,
      NOW_AT,
      8,
    );

    const text = sqlOf(0);
    expect(text).toContain('"events"."organizer_id" = $');
    expect(text).toContain('"events"."status" = $');
    expect(text).toContain('"events"."start_at" >= $');
    // Two upper bounds: the end of the range, and "now" (a future event has nothing to show).
    expect(text.match(/"events"\."start_at" < \$/g)).toHaveLength(2);
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        ORGANIZER,
        "published",
        FROM.toISOString(),
        TO.toISOString(),
        NOW_AT.toISOString(),
      ]),
    );
  });

  it("keeps an event nobody registered for, and counts only registrations that are still on", async () => {
    await organizerDashboardRepository.countAttendanceByEvent(
      ORGANIZER,
      FROM,
      TO,
      NOW_AT,
      8,
    );

    const text = sqlOf(0);
    // The status filter is in the JOIN condition, so a cancelled registration cannot drop the row.
    expect(text).toMatch(
      /left join "event_registrations" on \("event_registrations"\."event_id" = "events"\."id" and "event_registrations"\."status" = \$/,
    );
    expect(text).toContain('group by "events"."id"');
  });

  it("counts a person as having attended with an EXISTS, so two check-in days never count twice", async () => {
    await organizerDashboardRepository.countAttendanceByEvent(
      ORGANIZER,
      FROM,
      TO,
      NOW_AT,
      8,
    );

    const text = sqlOf(0);
    expect(text).toContain("filter (where exists (");
    expect(text).toContain(
      '"event_check_ins"."registration_id" = "event_registrations"."id"',
    );
    expect(text).not.toContain('join "event_check_ins"');
  });

  it("takes the most recent events first and stops at the limit", async () => {
    await organizerDashboardRepository.countAttendanceByEvent(
      ORGANIZER,
      FROM,
      TO,
      NOW_AT,
      8,
    );

    const text = sqlOf(0);
    expect(text).toContain('order by "events"."start_at" desc');
    expect(text).toContain("limit $");
    expect(statements[0].values).toContain(8);
  });
});

describe("organizerDashboardRepository.countVotersByPoll", () => {
  it("is limited to the polls of the organizer's own events that opened in the range", async () => {
    await organizerDashboardRepository.countVotersByPoll(ORGANIZER, FROM, TO);

    const text = sqlOf(0);
    expect(text).toContain('inner join "sessions"');
    expect(text).toContain('inner join "events"');
    expect(text).toContain('"events"."organizer_id" = $');
    expect(text).toContain('"polls"."opened_at" >= $');
    expect(text).toContain('"polls"."opened_at" < $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([ORGANIZER, FROM.toISOString(), TO.toISOString()]),
    );
  });

  it("leaves out drafts, and counts each person once per poll", async () => {
    await organizerDashboardRepository.countVotersByPoll(ORGANIZER, FROM, TO);

    const text = sqlOf(0);
    expect(text).toContain('"polls"."status" in ($');
    expect(statements[0].values).toEqual(
      expect.arrayContaining(["open", "closed"]),
    );
    expect(statements[0].values).not.toContain("draft");
    expect(text).toContain('count(distinct "poll_votes"."user_id")');
    expect(text).toContain('group by "polls"."id"');
  });

  it("lists the polls with the most voters first, and no more than 50", async () => {
    await organizerDashboardRepository.countVotersByPoll(ORGANIZER, FROM, TO);

    const text = sqlOf(0);
    expect(text).toContain("order by count(distinct");
    expect(statements[0].values).toContain(50);
  });
});
