import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database (the same way as the agenda repository's):
// a fake driver records every statement and answers with no rows, so these tests read the real SQL
// Drizzle builds. What the rows contain is the database's job; here we check scoping, that the
// overview only reads, and that "open" is decided by the time in SQL.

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

import {
  pollOverviewRepository,
  type OverviewScope,
} from "../poll-overview.repository";

const AT = new Date("2026-12-14T10:00:00.000Z");
const ORGANIZER = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const USER = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

const sqlOf = (index: number) => statements[index].text.replace(/\s+/g, " ");
const allSql = () => statements.map((s) => s.text.replace(/\s+/g, " "));

const list = (
  scope: OverviewScope,
  extra: Partial<
    Parameters<typeof pollOverviewRepository.listOverview>[0]
  > = {},
) =>
  pollOverviewRepository.listOverview({
    scope,
    at: AT,
    status: "all",
    limit: 5,
    offset: 0,
    ...extra,
  });

beforeEach(() => {
  statements.length = 0;
});

describe("pollOverviewRepository.listOverview: what it sends", () => {
  it("only reads: no statement writes", async () => {
    await list({ kind: "all" });

    expect(statements.length).toBeGreaterThan(0);
    for (const text of allSql()) {
      expect(text).not.toMatch(/^\s*(update|insert|delete)\b/i);
    }
  });

  it("lists only scheduled sessions of published events", async () => {
    await list({ kind: "all" });

    for (const text of allSql().filter((t) => t.includes('from "sessions"'))) {
      expect(text).toContain('"sessions"."status" = $');
      expect(text).toContain('"events"."status" = $');
    }
    const values = statements.flatMap((s) => s.values);
    expect(values).toEqual(expect.arrayContaining(["scheduled", "published"]));
  });

  it("scopes an organizer to the events of their profile", async () => {
    await list({ kind: "organizer", organizerId: ORGANIZER });

    expect(sqlOf(0)).toContain('"events"."organizer_id" = $');
    expect(statements[0].values).toContain(ORGANIZER);
  });

  it("scopes a speaker to the sessions linked to their speaker profile", async () => {
    await list({ kind: "speaker", userId: USER });

    expect(sqlOf(0)).toContain('"session_speakers"');
    expect(sqlOf(0)).toContain('"speaker_profiles"."user_id" = $');
    expect(statements[0].values).toContain(USER);
  });

  it("does not scope an admin to a person, but still honours the organizer filter", async () => {
    await list({ kind: "all" }, { organizerId: ORGANIZER });

    expect(sqlOf(0)).toContain('"events"."organizer_id" = $');
    statements.length = 0;
    await list({ kind: "all" });
    expect(sqlOf(0)).not.toContain('"events"."organizer_id" = $');
  });

  it("pages events with a stable order: the event id breaks ties", async () => {
    await list({ kind: "all" }, { limit: 5, offset: 10 });

    expect(sqlOf(0)).toMatch(
      /order by .*"events"\."id" asc limit \$\d+ offset \$\d+/,
    );
    expect(statements[0].values).toEqual(expect.arrayContaining([5, 10]));
  });
});

describe("pollOverviewRepository.listOverview: aggregates stay in reach", () => {
  it("limits the poll, vote and seat scans to the sessions in reach", async () => {
    await list({ kind: "organizer", organizerId: ORGANIZER });

    // The figures query joins the three scans; each one filters by a subquery of session ids.
    const totals = allSql().find((t) => t.includes("poll_agg"));
    expect(totals).toBeDefined();
    expect(totals).toMatch(
      /from "polls" where "polls"\."session_id" in \(select "sessions"\."id" from "sessions"/,
    );
    expect(totals).toMatch(
      /from "session_registrations" where \("session_registrations"\."status" = \$\d+ and "session_registrations"\."session_id" in \(select/,
    );
    // The organizer's id is a parameter of the scans too, not only of the list.
    const occurrences = statements
      .find((s) => s.text.includes("poll_agg"))!
      .values.filter((v) => v === ORGANIZER);
    expect(occurrences.length).toBeGreaterThanOrEqual(3);
  });
});

describe("pollOverviewRepository.listOverview: open is decided by the time", () => {
  it("counts an open poll past its planned closing time as closed, in SQL", async () => {
    await list({ kind: "all" });

    const totals = allSql().find((t) => t.includes("poll_agg"))!;
    // open = status open AND (closed_at is null OR closed_at > at)
    expect(totals).toMatch(
      /"polls"\."status" = \$\d+ and \("polls"\."closed_at" is null or "polls"\."closed_at" > \$\d+\)/,
    );
    // closed = status closed OR (status open AND closed_at <= at)
    expect(totals).toMatch(/"polls"\."closed_at" <= \$\d+/);
    expect(
      statements.find((s) => s.text.includes("poll_agg"))!.values,
    ).toContain(AT.toISOString());
  });

  it("uses the same rule for the Closed tab", async () => {
    await list({ kind: "all" }, { status: "closed" });

    expect(sqlOf(0)).toMatch(/exists \(select 1 from "polls" where/);
    expect(sqlOf(0)).toContain('"polls"."closed_at" <= $');
  });
});
