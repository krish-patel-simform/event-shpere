import { getTableConfig } from "drizzle-orm/pg-core";
import { agendaItemsTable } from "../agenda.schema";

// The table's rules, read from its definition (no database needed). They are the same rules the
// migration creates, so a changed rule fails here before it reaches a migration.
const config = getTableConfig(agendaItemsTable);
const column = (name: string) => config.columns.find((c) => c.name === name);

describe("agenda_items", () => {
  it("is keyed by the pair (user, session), so a session is in an agenda once", () => {
    expect(config.primaryKeys).toHaveLength(1);
    expect(config.primaryKeys[0].columns.map((c) => c.name)).toEqual([
      "user_id",
      "session_id",
    ]);
  });

  it("has a nullable position and no column for the event", () => {
    expect(column("position")?.notNull).toBe(false);
    expect(column("event_id")).toBeUndefined();
    expect(column("user_id")?.notNull).toBe(true);
    expect(column("session_id")?.notNull).toBe(true);
  });

  it("goes with the account but protects a planned session", () => {
    const actions = Object.fromEntries(
      config.foreignKeys.map((fk) => {
        const ref = fk.reference();
        return [ref.columns[0].name, fk.onDelete];
      }),
    );
    expect(actions).toEqual({ user_id: "cascade", session_id: "restrict" });
  });

  it("allows a missing position or a positive one, never zero or less", () => {
    expect(config.checks.map((c) => c.name)).toEqual([
      "agenda_items_position_positive",
    ]);
  });

  it("is indexed by session for the restrict check and 'who planned this'", () => {
    expect(config.indexes.map((i) => i.config.name)).toEqual([
      "agenda_items_session_idx",
    ]);
  });

  it("has no unique rule on position, because groups rank on their own", () => {
    expect(config.uniqueConstraints).toHaveLength(0);
    expect(config.indexes.every((i) => !i.config.unique)).toBe(true);
  });
});
