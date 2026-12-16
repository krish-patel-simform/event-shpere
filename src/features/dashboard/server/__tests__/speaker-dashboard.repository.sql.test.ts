import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with no rows (or one row of zeros for a plain count). We read the SQL Drizzle builds:
// above all that EVERY query is limited to the speaker's own sessions (through their speaker
// profile), plus the filters, the order and the limit. What the rows contain is the database's job.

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
        /count\(\*\)/.test(text) &&
        !/limit/.test(text) &&
        !/group by/.test(text);
      return isAggregate
        ? { rows: [[0, 0]], rowCount: 1, fields: [] }
        : { rows: [], rowCount: 0, fields: [] };
    },
  };
  return { db: drizzle({ client: fake as never, schema }) };
});

import { speakerDashboardRepository } from "../speaker-dashboard.repository";

const SPEAKER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = new Date("2026-12-14T10:00:00Z");
const SINCE = new Date("2026-12-01T00:00:00Z");
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

const PROFILE_JOIN =
  'inner join "speaker_profiles" on "speaker_profiles"."id" = "session_speakers"."speaker_id"';

beforeEach(() => {
  statements.length = 0;
});

describe("every query is limited to the speaker's own sessions", () => {
  it.each([
    [
      "countSessions",
      () => speakerDashboardRepository.countSessions(SPEAKER, NOW),
    ],
    [
      "countRegistrations",
      () => speakerDashboardRepository.countRegistrations(SPEAKER, SINCE),
    ],
    [
      "countRegistrationsByDay",
      () => speakerDashboardRepository.countRegistrationsByDay(SPEAKER, SINCE),
    ],
    [
      "countRegistrationsBefore",
      () => speakerDashboardRepository.countRegistrationsBefore(SPEAKER, SINCE),
    ],
    [
      "listUpcomingSessionsWithoutPoll",
      () =>
        speakerDashboardRepository.listUpcomingSessionsWithoutPoll(
          SPEAKER,
          NOW,
          5,
        ),
    ],
  ])(
    "%s goes through session_speakers and binds the user id on speaker_profiles.user_id",
    async (_name, run) => {
      await run();

      expect(statements.length).toBeGreaterThan(0);
      for (const statement of statements) {
        const text = statement.text.replace(/\s+/g, " ");
        expect(text).toContain(PROFILE_JOIN);
        expect(text).toContain('"speaker_profiles"."user_id" = $');
        expect(statement.values).toContain(SPEAKER);
        // The id is a bound parameter, never pasted into the SQL text.
        expect(statement.text).not.toContain(SPEAKER);
      }
    },
  );
});

describe("speakerDashboardRepository.countSessions", () => {
  it("counts upcoming (scheduled, not over) and drafts in one scan", async () => {
    const result = await speakerDashboardRepository.countSessions(SPEAKER, NOW);

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "sessions"');
    expect(text).toContain(
      'filter (where ("sessions"."status" = $1 and "sessions"."end_at" > $2))',
    );
    expect(text).toContain('filter (where "sessions"."status" = $3)');
    expect(statements[0].values).toEqual([
      "scheduled",
      NOW.toISOString(),
      "draft",
      SPEAKER,
    ]);
    expect(result).toEqual({ upcoming: 0, draft: 0 });
  });
});

describe("speakerDashboardRepository.countRegistrations", () => {
  it("counts bookings that are still on for scheduled sessions, and those since the week start", async () => {
    const result = await speakerDashboardRepository.countRegistrations(
      SPEAKER,
      SINCE,
    );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('from "session_registrations"');
    expect(text).toContain(
      'inner join "sessions" on "sessions"."id" = "session_registrations"."session_id"',
    );
    expect(text).toContain('"session_registrations"."status" = $');
    expect(text).toContain('"sessions"."status" = $');
    expect(text).toContain(
      'filter (where "session_registrations"."registered_at" >= $1)',
    );
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        SINCE.toISOString(),
        SPEAKER,
        "registered",
        "scheduled",
      ]),
    );
    expect(result).toEqual({ total: 0, thisWeek: 0 });
  });
});

describe("speakerDashboardRepository.countRegistrationsByDay", () => {
  const DAY =
    "to_char(date_trunc('day', \"session_registrations\".\"registered_at\" at time zone 'Asia/Kolkata'), 'YYYY-MM-DD')";

  it("groups bookings that are still on by their IST day, from the first day", async () => {
    const result = await speakerDashboardRepository.countRegistrationsByDay(
      SPEAKER,
      SINCE,
    );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    // The same expression in SELECT and GROUP BY: one value per day.
    expect(text).toContain(`select ${DAY}`);
    expect(text).toContain(`group by ${DAY}`);
    expect(text).toContain('"session_registrations"."registered_at" >= $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        SINCE.toISOString(),
        SPEAKER,
        "registered",
        "scheduled",
      ]),
    );
    expect(result).toEqual([]);
  });
});

describe("speakerDashboardRepository.countRegistrationsBefore", () => {
  it("counts bookings made BEFORE the given moment, so the running total starts at the right height", async () => {
    const result = await speakerDashboardRepository.countRegistrationsBefore(
      SPEAKER,
      SINCE,
    );

    expect(statements).toHaveLength(1);
    expect(sqlOf(0)).toContain('"session_registrations"."registered_at" < $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        SINCE.toISOString(),
        SPEAKER,
        "registered",
        "scheduled",
      ]),
    );
    expect(result).toBe(0);
  });
});

describe("speakerDashboardRepository.listUpcomingSessionsWithoutPoll", () => {
  it("keeps scheduled sessions that are not over and have no poll, soonest first, with the limit", async () => {
    const rows =
      await speakerDashboardRepository.listUpcomingSessionsWithoutPoll(
        SPEAKER,
        NOW,
        5,
      );

    expect(statements).toHaveLength(1);
    const text = sqlOf(0);
    expect(text).toContain('"sessions"."status" = $');
    expect(text).toContain('"sessions"."end_at" > $');
    expect(text).toMatch(
      /not exists \(select 1 from "polls" where "polls"\."session_id" = "sessions"\."id"\)/,
    );
    expect(text).toMatch(
      /order by "sessions"\."start_at" asc, "sessions"\."id" asc limit \$\d+/,
    );
    expect(statements[0].values).toEqual(
      expect.arrayContaining(["scheduled", NOW.toISOString(), SPEAKER, 5]),
    );
    expect(rows).toEqual([]);
  });
});
