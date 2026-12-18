import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { usersTable } from "./auth.schema";
import {
  eventRegistrationsTable,
  eventsTable,
  sessionsTable,
} from "./events.schema";
import { paymentsTable, refundsTable } from "./payments.schema";
import { pollsTable } from "./polls.schema";

/**
 * Every situation that creates a notification. Which channels each one uses (in-app, push, email)
 * is decided in code from this value (see docs/notifications-plan.md, "situation matrix").
 * "Forgot password" is not here: it is an email only, sent by the auth feature.
 */
export const notificationTypeEnum = pgEnum("notification_type", [
  "password_changed",
  "registration_confirmed",
  "payment_failed",
  "refund_processed",
  "registration_cancelled",
  "checked_in",
  "event_cancelled",
  "session_updated",
  "session_cancelled",
  "announcement",
  "poll_opened",
]);

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * One row per person per notification. The row IS the in-app notification; push_sent_at says
 * whether the push went out.
 *
 * The related rows are nullable foreign keys with "set null": a notification outlives the thing
 * it was about (a deleted payment must not delete the person's history).
 * Which one is filled depends on the type:
 *   event_id         event_cancelled
 *   session_id       session_updated, session_cancelled
 *   registration_id  registration_confirmed, registration_cancelled, checked_in
 *   payment_id       payment_failed
 *   refund_id        refund_processed
 *   poll_id          poll_opened (the person taps it and lands on that poll)
 */
export const notificationsTable = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // cascade: a notification is personal data, it goes with the account.
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    eventId: uuid("event_id").references(() => eventsTable.id, {
      onDelete: "set null",
    }),
    sessionId: uuid("session_id").references(() => sessionsTable.id, {
      onDelete: "set null",
    }),
    registrationId: uuid("registration_id").references(
      () => eventRegistrationsTable.id,
      { onDelete: "set null" },
    ),
    paymentId: uuid("payment_id").references(() => paymentsTable.id, {
      onDelete: "set null",
    }),
    refundId: uuid("refund_id").references(() => refundsTable.id, {
      onDelete: "set null",
    }),
    pollId: uuid("poll_id").references(() => pollsTable.id, {
      onDelete: "set null",
    }),
    // Only meaningful for "announcement": an urgent one is also emailed.
    isUrgent: boolean("is_urgent").notNull().default(false),
    // null = unread.
    readAt: timestamp("read_at", { withTimezone: true }),
    // null = the push was not sent (yet).
    pushSentAt: timestamp("push_sent_at", { withTimezone: true }),
    // null = the email was not sent (yet). Stamped after Resend accepted it, so a repeated job
    // sends nothing.
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The list: one person's notifications, newest first.
    index("notifications_user_created_idx").on(t.userId, t.createdAt.desc()),
    // The unread badge: only unread rows are in this index.
    index("notifications_user_unread_idx")
      .on(t.userId)
      .where(sql`${t.readAt} IS NULL`),
  ],
);

/**
 * One row per device (browser) that allowed push. endpoint + p256dh + auth are what the push
 * service needs to reach that device: treat them as secrets, never return them from an API.
 */
export const pushSubscriptionsTable = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // cascade: the device subscriptions disappear with the user.
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    // The device's address. Unique: two rows can never point at the same device.
    endpoint: text("endpoint").notNull().unique(),
    // The scrambling key.
    p256dh: text("p256dh").notNull(),
    // The second secret used with it.
    auth: text("auth").notNull(),
    // Only for a human-readable device list.
    userAgent: text("user_agent"),
    // Stamped every time a push to this row succeeds.
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    // Stamped when the push service says this address is dead.
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

export const notificationsRelations = relations(
  notificationsTable,
  ({ one }) => ({
    user: one(usersTable, {
      fields: [notificationsTable.userId],
      references: [usersTable.id],
    }),
    event: one(eventsTable, {
      fields: [notificationsTable.eventId],
      references: [eventsTable.id],
    }),
    session: one(sessionsTable, {
      fields: [notificationsTable.sessionId],
      references: [sessionsTable.id],
    }),
    registration: one(eventRegistrationsTable, {
      fields: [notificationsTable.registrationId],
      references: [eventRegistrationsTable.id],
    }),
    payment: one(paymentsTable, {
      fields: [notificationsTable.paymentId],
      references: [paymentsTable.id],
    }),
    refund: one(refundsTable, {
      fields: [notificationsTable.refundId],
      references: [refundsTable.id],
    }),
    poll: one(pollsTable, {
      fields: [notificationsTable.pollId],
      references: [pollsTable.id],
    }),
  }),
);

export const pushSubscriptionsRelations = relations(
  pushSubscriptionsTable,
  ({ one }) => ({
    user: one(usersTable, {
      fields: [pushSubscriptionsTable.userId],
      references: [usersTable.id],
    }),
  }),
);
