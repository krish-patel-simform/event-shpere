import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../../../db/schemas";

// The repository's SQL, checked without a database. A fake driver records every statement the
// repository sends (and answers with no rows), so these tests read the real SQL Drizzle builds:
// that every query is scoped to the user, that the reorder is one statement, and so on. What the
// rows then contain is the database's job and is not tested here.

type Statement = { text: string; values: unknown[] };
const statements: Statement[] = [];

jest.mock("server-only", () => ({}));
jest.mock("../../../../db/dbClient", () => {
  const fake = {
    // Drizzle sends the text in the first argument and the parameters in the second.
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

import { agendaRepository } from "../agenda.repository";

const USER = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const SESSION = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OTHER = "7b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";
const FROM = new Date("2026-12-09T00:00:00.000Z");
const TO = new Date("2026-12-10T00:00:00.000Z");

const sqlOf = (index = 0) => statements[index].text.replace(/\s+/g, " ");

beforeEach(() => {
  statements.length = 0;
});

describe("agendaRepository: reading the agenda", () => {
  it("scopes a day's agenda to the user, by start time, in agenda order", async () => {
    await agendaRepository.listAgendaBetween(USER, FROM, TO);

    const text = sqlOf();
    expect(text).toContain('"agenda_items"."user_id" = $');
    expect(text).toContain('"sessions"."start_at" >= $');
    expect(text).toContain('"sessions"."start_at" < $');
    // Position first, empty last, then when it was added, then the id: a stable order.
    expect(text).toMatch(
      /order by "agenda_items"\."position" asc nulls last, "agenda_items"\."created_at" asc, "agenda_items"\."session_id" asc/,
    );
    expect(statements[0].values).toContain(USER);
  });

  it("looks a single item up by the pair (user, session)", async () => {
    await agendaRepository.findAgendaItem(USER, SESSION);

    const text = sqlOf();
    expect(text).toContain('"agenda_items"."user_id" = $');
    expect(text).toContain('"agenda_items"."session_id" = $');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([USER, SESSION]),
    );
  });
});

describe("agendaRepository: writing", () => {
  it("adds with ON CONFLICT DO NOTHING, so a repeat is one row", async () => {
    await agendaRepository.insertItem(USER, SESSION);

    const text = sqlOf();
    expect(text).toContain('insert into "agenda_items"');
    expect(text).toContain("on conflict do nothing");
    expect(statements[0].values).toEqual(
      expect.arrayContaining([USER, SESSION]),
    );
  });

  it("removes only the row of this user and this session", async () => {
    await agendaRepository.deleteItem(USER, SESSION);

    const text = sqlOf();
    expect(text).toContain('delete from "agenda_items"');
    expect(text).toContain('"user_id" = $');
    expect(text).toContain('"session_id" = $');
  });

  it("locks the user's rows before a reorder", async () => {
    await agendaRepository.transaction((tx) =>
      agendaRepository.lockAgenda(USER, tx),
    );

    const lock = statements.find((s) => /for update/i.test(s.text));
    expect(lock?.text).toContain('"agenda_items"."user_id" = $');
  });

  it("writes every position in ONE statement, only for this user's rows", async () => {
    await agendaRepository.transaction((tx) =>
      agendaRepository.setPositions(USER, [SESSION, OTHER], tx),
    );

    const updates = statements.filter((s) => /^update/i.test(s.text));
    expect(updates).toHaveLength(1);
    const text = updates[0].text.replace(/\s+/g, " ");
    expect(text).toContain('"position" = case "agenda_items"."session_id"');
    expect(text).toContain("when $");
    // The column's own rule refreshes updated_at.
    expect(text).toContain('"updated_at" = $');
    expect(text).toContain('"user_id" = $');
    expect(updates[0].values).toEqual(
      expect.arrayContaining([USER, SESSION, OTHER, 1, 2]),
    );
  });

  it("runs the reorder inside a transaction", async () => {
    await agendaRepository.transaction((tx) =>
      agendaRepository.setPositions(USER, [SESSION, OTHER], tx),
    );

    expect(statements[0].text.toLowerCase()).toBe("begin");
    expect(statements.at(-1)?.text.toLowerCase()).toBe("commit");
  });
});

describe("agendaRepository: the sessions a person can still plan", () => {
  const filter = {
    from: FROM,
    to: TO,
    now: new Date("2026-12-07T09:00:00.000Z"),
    limit: 500,
  };

  it("keeps to events the user holds a ticket for, not ended, published", async () => {
    await agendaRepository.listPlannable(USER, filter);

    const text = sqlOf();
    expect(text).toContain('"events"."status" = $');
    expect(text).toContain('"events"."end_at" > $');
    // Only events the user holds a standing ticket for (the seat is read, not required).
    expect(text).toMatch(
      /exists \(select 1 from "event_registrations" where \("event_registrations"\."event_id" = "events"\."id" and "event_registrations"\."user_id" = \$\d+ and "event_registrations"\."status" = \$\d+\)\)/,
    );
    // Sessions that are over are left out; drafts never appear.
    expect(text).toContain('"sessions"."end_at" > $');
    expect(text).toContain('"sessions"."status" in ($');
    expect(statements[0].values).toEqual(
      expect.arrayContaining([
        USER,
        "published",
        "registered",
        "scheduled",
        "cancelled",
      ]),
    );
    expect(text).toContain("limit $");
  });

  it("has no search clause without a search text", async () => {
    await agendaRepository.listPlannable(USER, filter);

    expect(sqlOf()).not.toMatch(/ilike/i);
  });

  it("searches title, hall and speaker, and escapes LIKE characters", async () => {
    await agendaRepository.listPlannable(USER, { ...filter, search: "100%_a" });

    const text = sqlOf();
    expect(text).toMatch(/"sessions"."title" ilike \$/i);
    expect(text).toMatch(/"halls"."name" ilike \$/i);
    expect(text).toMatch(/ilike \$\d+\s*\)/i);
    // % and _ typed by the person lose their meaning: they are escaped with a backslash.
    expect(statements[0].values).toContain("%100\\%\\_a%");
  });
});
