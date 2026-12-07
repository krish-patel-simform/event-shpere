import { relations, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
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
 * The personal agenda: one row means "this person plans to attend this session". It holds no seat
 * (seats are `session_registrations`) and has no limit. A person can plan sessions of any number
 * of events, so there is no event column: the event comes from the session.
 *
 * The primary key is the pair (user, session): a session is in an agenda once, and "my agenda" is
 * a lookup on the first column. Nothing else references a row, so it needs no id of its own.
 */
export const agendaItemsTable = pgTable(
  "agenda_items",
  {
    // Personal data: it goes when the account goes.
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    // restrict: a session that is in someone's agenda is cancelled, never deleted.
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessionsTable.id, { onDelete: "restrict" }),
    // Rank inside a group of overlapping sessions: 1 is the first choice, higher numbers are
    // backups. Null until the person reorders a group. It is NOT unique per person: two different
    // groups can both have a 1. Read it as: position, nulls last, then created_at, then session.
    position: integer("position"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.sessionId] }),
    // "Who planned this session", and the restrict check when a session is deleted.
    index("agenda_items_session_idx").on(t.sessionId),
    check(
      "agenda_items_position_positive",
      sql`${t.position} IS NULL OR ${t.position} > 0`,
    ),
  ],
);

export const agendaItemsRelations = relations(agendaItemsTable, ({ one }) => ({
  user: one(usersTable, {
    fields: [agendaItemsTable.userId],
    references: [usersTable.id],
  }),
  session: one(sessionsTable, {
    fields: [agendaItemsTable.sessionId],
    references: [sessionsTable.id],
  }),
}));

export type AgendaItem = typeof agendaItemsTable.$inferSelect;
export type NewAgendaItem = typeof agendaItemsTable.$inferInsert;
