import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with one row of zero. We read the SQL Drizzle builds: above all that EVERY query is
// limited to the signed-in speaker, plus the day window, the statuses and the scope. What the
// rows contain is the database's job.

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

import { speakerScheduleRepository } from "../speaker-schedule.repository";

const USER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const FROM = new Date("2026-12-09T18:30:00Z");
const TO = new Date("2026-12-10T18:30:00Z");
const NOW = new Date("2026-12-10T10:00:00Z");
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

const day = (scope: "mine" | "programme") =>
  speakerScheduleRepository.listDay({
    userId: USER,
    scope,
    from: FROM,
    to: TO,
    now: NOW,
  });

beforeEach(() => {
  statements.length = 0;
});

describe("every query is limited to the signed-in speaker", () => {
  it.each([
    [
      "listDays",
      () => speakerScheduleRepository.listDays({ userId: USER, scope: "mine" }),
    ],
    ["listDay", () => day("mine")],
  ])(
    "%s binds the user id on the speaker profile, never in the SQL text",
    async (_name, run) => {
      await run();

      expect(sqlOf(0)).toContain('"speaker_profiles"."user_id" = $');
      expect(statements[0].values).toContain(USER);
      expect(statements[0].text).not.toContain(USER);
    },
  );

  it("links a session to the speaker through session_speakers", async () => {
    await day("mine");

    expect(sqlOf(0)).toContain(
      '"session_speakers"."session_id" = "sessions"."id"',
    );
  });
});

describe("speakerScheduleRepository.listDays", () => {
  it("groups the sessions by their IST day and counts them, oldest day first", async () => {
    await speakerScheduleRepository.listDays({ userId: USER, scope: "mine" });

    const text = sqlOf(0);
    expect(text).toContain("at time zone 'Asia/Kolkata'");
    expect(text).toContain("count(*)::int");
    expect(text).toContain("group by to_char(");
    expect(text).toContain("order by to_char(");
  });

  it("lists only placed sessions: scheduled or cancelled, in a published or cancelled event", async () => {
    await speakerScheduleRepository.listDays({ userId: USER, scope: "mine" });

    const text = sqlOf(0);
    expect(text).toContain('"sessions"."start_at" is not null');
    expect(text).toContain('"sessions"."status" in ($');
    expect(text).toContain('"events"."status" in ($');
    expect(statements[0].values).toEqual(
      expect.arrayContaining(["scheduled", "cancelled", "published"]),
    );
    expect(statements[0].values).not.toContain("draft");
  });

  it("does not look at other speakers' sessions in the mine scope", async () => {
    await speakerScheduleRepository.listDays({ userId: USER, scope: "mine" });

    expect(sqlOf(0)).not.toContain("their_session");
  });

  it("adds the other speakers' live sessions of the speaker's own events in the programme scope", async () => {
    await speakerScheduleRepository.listDays({
      userId: USER,
      scope: "programme",
    });

    const text = sqlOf(0);
    expect(text).toContain('"their_session"');
    expect(text).toContain('"sessions"."event_id" in (select');
    // Others' sessions only when scheduled in a published event; the speaker's own stay as before.
    expect(text).toContain(' or ("sessions"."status" = $');
  });
});

describe("speakerScheduleRepository.listDay", () => {
  it("takes the day's window: start inclusive, end exclusive, both bound", async () => {
    await day("mine");

    expect(sqlOf(0)).toContain('"sessions"."start_at" >= $');
    expect(sqlOf(0)).toContain('"sessions"."start_at" < $');
    // Drizzle hands a Date to the driver as its ISO text.
    expect(statements[0].values).toEqual(
      expect.arrayContaining([FROM.toISOString(), TO.toISOString()]),
    );
  });

  it("orders earliest first, with the end and the id as tie-breakers", async () => {
    await day("mine");

    expect(sqlOf(0)).toContain(
      'order by "sessions"."start_at" asc, "sessions"."end_at" asc, "sessions"."id" asc',
    );
  });

  it("reads the presenters of the day's sessions in one extra query, in the organizer's order", async () => {
    await day("mine");

    expect(statements).toHaveLength(2);
    expect(sqlOf(1)).toContain('"session_speakers"."session_id" in ($');
    expect(sqlOf(1)).toContain('order by "session_speakers"."display_order"');
  });

  it("does not look at other speakers' sessions in the mine scope", async () => {
    await day("mine");

    expect(sqlOf(0)).not.toContain("their_session");
  });

  it("adds the programme of the speaker's events in the programme scope", async () => {
    await day("programme");

    expect(sqlOf(0)).toContain('"their_session"');
  });
});
