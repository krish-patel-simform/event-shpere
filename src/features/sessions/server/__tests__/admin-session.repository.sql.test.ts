import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database: a fake driver records every statement and
// answers with no rows. We read the SQL Drizzle builds (filters, escaping, paging, one scan for
// the tab counts); what the rows contain is the database's job.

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

import { adminSessionRepository } from "../admin-session.repository";

const EVENT = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const ORGANIZER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const base = { status: "all" as const, limit: 10, offset: 20 };
const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("adminSessionRepository.listAll", () => {
  it("sends three read statements: the page, the total and the tab counts", async () => {
    const result = await adminSessionRepository.listAll(base);

    expect(statements).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      expect(sqlOf(i)).toMatch(/^select /);
    }
    expect(result).toEqual({
      rows: [],
      total: 0,
      counts: { all: 0, scheduled: 0, draft: 0, cancelled: 0, past: 0 },
    });
  });

  it("pages with limit and offset", async () => {
    await adminSessionRepository.listAll(base);

    expect(sqlOf(0)).toMatch(/limit \$\d+ offset \$\d+/);
    expect(statements[0].values).toEqual(expect.arrayContaining([10, 20]));
  });

  it("filters by event, organizer, format and type, in the page and in the total", async () => {
    await adminSessionRepository.listAll({
      ...base,
      eventId: EVENT,
      organizerId: ORGANIZER,
      mode: "online",
      type: "workshop",
    });

    for (const index of [0, 1]) {
      expect(sqlOf(index)).toContain('"sessions"."event_id" = $');
      expect(sqlOf(index)).toContain('"events"."organizer_id" = $');
      expect(sqlOf(index)).toContain('"sessions"."mode" = $');
      expect(sqlOf(index)).toContain('"sessions"."type" = $');
      expect(statements[index].values).toEqual(
        expect.arrayContaining([EVENT, ORGANIZER, "online", "workshop"]),
      );
    }
  });

  it("searches the title case-insensitively and escapes LIKE wildcards", async () => {
    await adminSessionRepository.listAll({ ...base, search: "50%_off" });

    expect(sqlOf(0)).toContain('"sessions"."title" ilike $');
    const pattern = statements[0].values.find(
      (v) => typeof v === "string" && v.includes("off"),
    );
    // The user's % and _ must not act as wildcards.
    expect(pattern).toBe("%50\\%\\_off%");
  });

  it("leaves out the filters that were not asked for", async () => {
    await adminSessionRepository.listAll(base);

    expect(sqlOf(0)).not.toContain('"sessions"."title" ilike');
    expect(sqlOf(0)).not.toContain('"events"."organizer_id" = $');
  });

  it("counts every tab in one scan that ignores the search and the selects", async () => {
    await adminSessionRepository.listAll({
      ...base,
      search: "x",
      eventId: EVENT,
    });

    const counts = sqlOf(2);
    expect(counts).toContain("count(*) filter (where");
    expect(counts).not.toContain("ilike");
    expect(counts).not.toContain('"sessions"."event_id" = $');
    expect(statements[2].values).not.toContain(EVENT);
  });
});
