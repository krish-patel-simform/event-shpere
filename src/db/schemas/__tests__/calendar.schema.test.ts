import { getTableConfig } from "drizzle-orm/pg-core";
import {
  calendarConnectionStatusEnum,
  calendarConnectionsTable,
  calendarSyncedEventsTable,
} from "../calendar.schema";

// The tables' rules, read from their definitions (no database needed). They are the same rules the
// migration creates, so a changed rule fails here before it reaches a migration.
const connections = getTableConfig(calendarConnectionsTable);
const synced = getTableConfig(calendarSyncedEventsTable);
const column = (config: typeof connections, name: string) =>
  config.columns.find((c) => c.name === name);
const deleteActions = (config: typeof connections) =>
  Object.fromEntries(
    config.foreignKeys.map((fk) => [
      fk.reference().columns[0].name,
      fk.onDelete,
    ]),
  );

describe("calendar_connections", () => {
  it("has one row per user: the user is the primary key", () => {
    expect(column(connections, "user_id")?.primary).toBe(true);
    expect(connections.primaryKeys).toHaveLength(0);
    expect(column(connections, "id")).toBeUndefined();
  });

  it("stores only an encrypted refresh token, never an access token", () => {
    expect(column(connections, "refresh_token_encrypted")?.notNull).toBe(true);
    expect(column(connections, "access_token")).toBeUndefined();
    expect(column(connections, "refresh_token")).toBeUndefined();
  });

  it("starts connected with auto sync off", () => {
    expect(column(connections, "status")?.default).toBe("connected");
    expect(column(connections, "auto_sync")?.default).toBe(false);
  });

  it("knows two statuses", () => {
    expect(calendarConnectionStatusEnum.enumValues).toEqual([
      "connected",
      "needs_reconnect",
    ]);
  });

  it("goes with the account", () => {
    expect(deleteActions(connections)).toEqual({ user_id: "cascade" });
  });
});

describe("calendar_synced_events", () => {
  it("is keyed by the pair (user, session), so a session is synced once", () => {
    expect(synced.primaryKeys).toHaveLength(1);
    expect(synced.primaryKeys[0].columns.map((c) => c.name)).toEqual([
      "user_id",
      "session_id",
    ]);
  });

  it("must keep the Google event id, or the event cannot be updated or deleted", () => {
    expect(column(synced, "google_event_id")?.notNull).toBe(true);
    expect(column(synced, "calendar_id")?.default).toBe("primary");
  });

  it("goes with the account but protects a synced session", () => {
    expect(deleteActions(synced)).toEqual({
      user_id: "cascade",
      session_id: "restrict",
    });
  });

  it("does not point at the agenda, so its row outlives an agenda item", () => {
    const targets = synced.foreignKeys.map(
      (fk) => getTableConfig(fk.reference().foreignTable).name,
    );
    expect(targets).not.toContain("agenda_items");
  });

  it("is indexed by session", () => {
    expect(synced.indexes.map((i) => i.config.name)).toEqual([
      "calendar_synced_events_session_idx",
    ]);
  });
});
