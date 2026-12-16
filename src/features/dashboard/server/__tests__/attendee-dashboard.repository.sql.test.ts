import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with one row of zero. We read the SQL Drizzle builds: above all that EVERY query is
// limited to the signed-in user's own rows, plus the filters. What the rows contain is the
// database's job.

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
      return { rows: [[0]], rowCount: 1, fields: [] };
    },
  };
  return { db: drizzle({ client: fake as never, schema }) };
});

import { attendeeDashboardRepository } from "../attendee-dashboard.repository";

const USER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = new Date("2026-12-14T10:00:00Z");
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("every query is limited to the signed-in user's own rows", () => {
  it.each([
    [
      "countUpcomingEvents",
      () => attendeeDashboardRepository.countUpcomingEvents(USER, NOW),
      '"event_registrations"."user_id" = $',
    ],
    [
      "countUpcomingBookedSessions",
      () => attendeeDashboardRepository.countUpcomingBookedSessions(USER, NOW),
      '"session_registrations"."user_id" = $',
    ],
    [
      "countPollsVoted",
      () => attendeeDashboardRepository.countPollsVoted(USER),
      '"poll_votes"."user_id" = $',
    ],
  ])(
    "%s binds the user id in a WHERE on the user_id column",
    async (_n, run, where) => {
      await run();

      expect(statements).toHaveLength(1);
      expect(sqlOf(0)).toContain(where);
      expect(statements[0].values).toContain(USER);
      // The id is a bound parameter, never pasted into the SQL text.
      expect(statements[0].text).not.toContain(USER);
    },
  );
});

describe("attendeeDashboardRepository.countUpcomingEvents", () => {
  it("counts tickets that are still on, for published events that are not over", async () => {
    const result = await attendeeDashboardRepository.countUpcomingEvents(
      USER,
      NOW,
    );

    const text = sqlOf(0);
    expect(text).toContain('from "event_registrations"');
    expect(text).toContain(
      'inner join "events" on "events"."id" = "event_registrations"."event_id"',
    );
    expect(text).toContain('"event_registrations"."status" = $');
    expect(text).toContain('"events"."status" = $');
    expect(text).toContain('"events"."end_at" > $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        USER,
        "registered",
        "published",
        NOW.toISOString(),
      ]),
    );
    expect(result).toBe(0);
  });
});

describe("attendeeDashboardRepository.countUpcomingBookedSessions", () => {
  it("counts seats that are booked (not held for a payment) in scheduled sessions of a published event that is not over, even a session that is already over", async () => {
    const result =
      await attendeeDashboardRepository.countUpcomingBookedSessions(USER, NOW);

    const text = sqlOf(0);
    expect(text).toContain('from "session_registrations"');
    expect(text).toContain(
      'inner join "sessions" on "sessions"."id" = "session_registrations"."session_id"',
    );
    expect(text).toContain(
      'inner join "events" on "events"."id" = "sessions"."event_id"',
    );
    expect(text).toContain('"session_registrations"."status" = $');
    expect(text).toContain('"sessions"."status" = $');
    // The EVENT must not be over; the session's own end is not checked: in an event running today,
    // a session that ended this morning is still a booked one.
    expect(text).toContain('"events"."end_at" > $');
    expect(text).not.toContain('"sessions"."end_at"');
    expect(text).toContain('"events"."status" = $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        USER,
        "registered",
        "scheduled",
        "published",
        NOW.toISOString(),
      ]),
    );
    expect(result).toBe(0);
  });
});

describe("attendeeDashboardRepository.countPollsVoted", () => {
  it("counts DIFFERENT polls, so a multiple-choice vote (one row per option) is one", async () => {
    const result = await attendeeDashboardRepository.countPollsVoted(USER);

    // One table in the query, so Drizzle writes the bare column name.
    expect(sqlOf(0)).toContain('count(distinct "poll_id")');
    expect(sqlOf(0)).toContain('from "poll_votes"');
    expect(result).toBe(0);
  });
});
