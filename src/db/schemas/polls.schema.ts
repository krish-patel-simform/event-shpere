import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth.schema";
import { sessionsTable } from "./events.schema";

export const pollTypeEnum = pgEnum("poll_type", [
  "single_choice",
  "multiple_choice",
]);

// draft = being written, open = live (people vote), closed = finished. "Reopen" does not exist.
export const pollStatusEnum = pgEnum("poll_status", [
  "draft",
  "open",
  "closed",
]);

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * A question asked in one session. Created by the session's speaker, the event's organizer or an
 * admin; answered by people registered for the event.
 *
 * Time check: a draft has no times. An open poll has opened_at, and may have a closed_at: the
 * time it is planned to close (always after opened_at; empty = the organizer closes it by hand).
 * A closed poll has both, with closed_at >= opened_at: the moment it really closed (the planned
 * time when it closed by itself, "now" when it was closed by hand). So status and times can never
 * disagree. A session may have several open polls at the same time.
 */
export const pollsTable = pgTable(
  "polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // cascade: only drafts are deleted, and a draft has no votes. A session itself is never
    // deleted once published (it is cancelled), so votes are never lost this way.
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessionsTable.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    question: text("question").notNull(),
    type: pollTypeEnum("type").notNull().default("single_choice"),
    status: pollStatusEnum("status").notNull().default("draft"),
    // Whether attendees see the results while the poll is open. Managers always do.
    showResults: boolean("show_results").notNull().default(false),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("polls_session_status_idx").on(t.sessionId, t.status),
    // Finds the open polls whose planned close time has passed (the "settle" statement).
    index("polls_open_due_idx")
      .on(t.closedAt)
      .where(sql`${t.status} = 'open' AND ${t.closedAt} IS NOT NULL`),
    // Target of poll_votes' composite foreign key: a vote's copy of the type cannot drift.
    uniqueIndex("polls_id_type_unique").on(t.id, t.type),
    check(
      "polls_status_matches_times",
      sql`(${t.status} = 'draft' AND ${t.openedAt} IS NULL AND ${t.closedAt} IS NULL)
        OR (${t.status} = 'open' AND ${t.openedAt} IS NOT NULL AND (${t.closedAt} IS NULL OR ${t.closedAt} > ${t.openedAt}))
        OR (${t.status} = 'closed' AND ${t.openedAt} IS NOT NULL AND ${t.closedAt} IS NOT NULL AND ${t.closedAt} >= ${t.openedAt})`,
    ),
    check("polls_question_not_blank", sql`length(btrim(${t.question})) > 0`),
  ],
);

export const pollOptionsTable = pgTable(
  "poll_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => pollsTable.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    // The same answer cannot appear twice in one poll, whatever its case.
    uniqueIndex("poll_options_poll_label_unique").on(
      t.pollId,
      sql`lower(${t.label})`,
    ),
    // Looks redundant (id is already unique), but poll_votes' composite foreign key needs it:
    // it proves a voted option belongs to the voted poll.
    uniqueIndex("poll_options_id_poll_unique").on(t.id, t.pollId),
    check("poll_options_label_not_blank", sql`length(btrim(${t.label})) > 0`),
  ],
);

/**
 * One row per option a person picked. A single-choice poll allows one row per person (partial
 * unique index on poll_type), a multiple-choice poll one per option. Removing a vote deletes the
 * person's rows of that poll; there is no "changed" state.
 */
export const pollVotesTable = pgTable(
  "poll_votes",
  {
    pollId: uuid("poll_id")
      .notNull()
      .references(() => pollsTable.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "restrict" }),
    optionId: uuid("option_id").notNull(),
    // A copy of polls.type, kept equal by the composite foreign key below.
    pollType: pollTypeEnum("poll_type").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.pollId, t.userId, t.optionId] }),
    foreignKey({
      columns: [t.optionId, t.pollId],
      foreignColumns: [pollOptionsTable.id, pollOptionsTable.pollId],
      name: "poll_votes_option_in_poll_fk",
    }),
    foreignKey({
      columns: [t.pollId, t.pollType],
      foreignColumns: [pollsTable.id, pollsTable.type],
      name: "poll_votes_poll_type_fk",
    }),
    // POLL-3: one vote per person in a single-choice poll, enforced by the database.
    uniqueIndex("poll_votes_single_choice_unique")
      .on(t.pollId, t.userId)
      .where(sql`${t.pollType} = 'single_choice'`),
    // Results: count per option.
    index("poll_votes_option_idx").on(t.optionId),
    index("poll_votes_user_idx").on(t.userId),
  ],
);

export const pollsRelations = relations(pollsTable, ({ one, many }) => ({
  session: one(sessionsTable, {
    fields: [pollsTable.sessionId],
    references: [sessionsTable.id],
  }),
  options: many(pollOptionsTable),
}));

export const pollOptionsRelations = relations(pollOptionsTable, ({ one }) => ({
  poll: one(pollsTable, {
    fields: [pollOptionsTable.pollId],
    references: [pollsTable.id],
  }),
}));

export type PollRecord = typeof pollsTable.$inferSelect;
export type PollOptionRecord = typeof pollOptionsTable.$inferSelect;
export type PollVoteRecord = typeof pollVotesTable.$inferSelect;
