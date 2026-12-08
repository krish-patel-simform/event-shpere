import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth.schema";
import { sessionsTable } from "./events.schema";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * `connected`: the refresh token works. `needs_reconnect`: Google answered `invalid_grant` (the
 * person revoked access, or the token expired), so the person has to click Connect again.
 */
export const calendarConnectionStatusEnum = pgEnum(
  "calendar_connection_status",
  ["connected", "needs_reconnect"],
);

/**
 * The link between one account and one Google account. One row per user, so the user is the
 * primary key and the row needs no id of its own.
 *
 * Only the refresh token is stored, and only encrypted (AES-256-GCM, key in an env var). The
 * access token lives about an hour, so it is fetched from Google on every sync and never saved.
 * The encrypted token is read by the calendar service alone and never returned by any API.
 */
export const calendarConnectionsTable = pgTable("calendar_connections", {
  // Personal data and a secret: both go when the account goes.
  userId: uuid("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  // Shown as "Connected as riya@gmail.com". 320 is the longest valid email address.
  googleEmail: varchar("google_email", { length: 320 }).notNull(),
  // Encrypted text (iv + auth tag + cipher), not the raw token.
  refreshTokenEncrypted: text("refresh_token_encrypted").notNull(),
  // What Google granted, e.g. the calendar.events URL. Kept to notice a narrower grant.
  scope: text("scope").notNull(),
  status: calendarConnectionStatusEnum("status").notNull().default("connected"),
  // The toggle for the later auto-sync step. Off until the person turns it on.
  autoSync: boolean("auto_sync").notNull().default(false),
  connectedAt: timestamp("connected_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * One row per session that was pushed to a person's Google Calendar. It is what lets sync UPDATE
 * and DELETE the Google event later: without `google_event_id` the event cannot be found again.
 *
 * It does NOT point at `agenda_items`. When a session leaves the agenda, this row must survive
 * until sync has deleted the Google event, and only then is the row removed.
 *
 * The primary key is the pair (user, session): a session is synced to a person once.
 */
export const calendarSyncedEventsTable = pgTable(
  "calendar_synced_events",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    // restrict: a session that sits in someone's Google Calendar is cancelled, never deleted.
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessionsTable.id, { onDelete: "restrict" }),
    // The id Google gave the event.
    googleEventId: text("google_event_id").notNull(),
    // "primary" is the person's main calendar.
    calendarId: varchar("calendar_id", { length: 255 })
      .notNull()
      .default("primary"),
    // Last time this event was pushed (insert or update).
    syncedAt: timestamp("synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.sessionId] }),
    // The restrict check when a session is deleted, and "who synced this session" when its time
    // changes (the later auto-sync step).
    index("calendar_synced_events_session_idx").on(t.sessionId),
  ],
);

export const calendarConnectionsRelations = relations(
  calendarConnectionsTable,
  ({ one }) => ({
    user: one(usersTable, {
      fields: [calendarConnectionsTable.userId],
      references: [usersTable.id],
    }),
  }),
);

export const calendarSyncedEventsRelations = relations(
  calendarSyncedEventsTable,
  ({ one }) => ({
    user: one(usersTable, {
      fields: [calendarSyncedEventsTable.userId],
      references: [usersTable.id],
    }),
    session: one(sessionsTable, {
      fields: [calendarSyncedEventsTable.sessionId],
      references: [sessionsTable.id],
    }),
  }),
);

export type CalendarConnection = typeof calendarConnectionsTable.$inferSelect;
export type NewCalendarConnection =
  typeof calendarConnectionsTable.$inferInsert;
export type CalendarSyncedEvent = typeof calendarSyncedEventsTable.$inferSelect;
export type NewCalendarSyncedEvent =
  typeof calendarSyncedEventsTable.$inferInsert;
