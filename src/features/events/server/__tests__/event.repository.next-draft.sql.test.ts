import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with no rows. We read the SQL Drizzle builds for "the organizer's draft closest to
// launch": whose events, which status, which end, which order, how many.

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
      return { rows: [], rowCount: 0, fields: [] };
    },
  };
  return { db: drizzle({ client: fake as never, schema }) };
});

import { eventRepository } from "../event.repository";

const ORGANIZER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = new Date("2026-12-14T10:00:00Z");
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("eventRepository.findNextDraft", () => {
  it("answers null when the organizer has no draft", async () => {
    expect(await eventRepository.findNextDraft(ORGANIZER, NOW)).toBeNull();
    expect(statements).toHaveLength(1);
  });

  it("looks only at the organizer's own drafts that have not ended yet", async () => {
    await eventRepository.findNextDraft(ORGANIZER, NOW);

    const text = sqlOf(0);
    expect(text).toContain('"events"."organizer_id" = $');
    expect(text).toContain('"events"."status" = $');
    expect(text).toContain('"events"."end_at" > $');
    // Bound parameters, never pasted into the SQL text.
    expect(statements[0].values).toEqual(
      expect.arrayContaining([ORGANIZER, "draft", NOW.toISOString()]),
    );
    expect(text).not.toContain(ORGANIZER);
  });

  it("takes the soonest start first, id as the tie-break, and only one row", async () => {
    await eventRepository.findNextDraft(ORGANIZER, NOW);

    expect(sqlOf(0)).toMatch(
      /order by "events"\."start_at" asc, "events"\."id" asc limit \$\d+/,
    );
    expect(statements[0].values).toContain(1);
  });

  it("reads the session counts and the venue and CMS ids the checklist needs", async () => {
    await eventRepository.findNextDraft(ORGANIZER, NOW);

    const text = sqlOf(0);
    expect(text).toContain('"events"."venue_id"');
    expect(text).toContain('"events"."cms_event_id"');
    expect(text).toContain('from "sessions"');
  });
});
