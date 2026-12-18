import { getTableConfig } from "drizzle-orm/pg-core";
import {
  notificationTypeEnum,
  notificationsTable,
  pushSubscriptionsTable,
} from "../notifications.schema";

// The tables' rules, read from their definitions (no database needed). They are the same rules the
// migration creates, so a changed rule fails here before it reaches a migration.
const notifications = getTableConfig(notificationsTable);
const subscriptions = getTableConfig(pushSubscriptionsTable);
const column = (config: typeof notifications, name: string) =>
  config.columns.find((c) => c.name === name);
const deleteActions = (config: typeof notifications) =>
  Object.fromEntries(
    config.foreignKeys.map((fk) => [
      fk.reference().columns[0].name,
      fk.onDelete,
    ]),
  );
const targets = (config: typeof notifications) =>
  Object.fromEntries(
    config.foreignKeys.map((fk) => [
      fk.reference().columns[0].name,
      getTableConfig(fk.reference().foreignTable).name,
    ]),
  );

describe("notification_type", () => {
  it("lists every situation that creates a notification", () => {
    expect(notificationTypeEnum.enumValues).toEqual([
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
  });

  it("has no type for the forgot-password email (it is not a notification)", () => {
    expect(notificationTypeEnum.enumValues).not.toContain("password_reset");
    expect(notificationTypeEnum.enumValues).not.toContain("forgot_password");
  });
});

describe("notifications", () => {
  it("always has an owner, a type and a title", () => {
    expect(column(notifications, "user_id")?.notNull).toBe(true);
    expect(column(notifications, "type")?.notNull).toBe(true);
    expect(column(notifications, "title")?.notNull).toBe(true);
    expect(column(notifications, "body")?.notNull).toBe(false);
  });

  it("is not urgent by default", () => {
    const urgent = column(notifications, "is_urgent");
    expect(urgent?.notNull).toBe(true);
    expect(urgent?.default).toBe(false);
  });

  it("starts unread, with no push and no email sent (all null)", () => {
    expect(column(notifications, "read_at")?.notNull).toBe(false);
    expect(column(notifications, "push_sent_at")?.notNull).toBe(false);
    expect(column(notifications, "email_sent_at")?.notNull).toBe(false);
  });

  it("points at the things it is about, and each link is optional", () => {
    expect(targets(notifications)).toEqual({
      user_id: "users",
      event_id: "events",
      session_id: "sessions",
      registration_id: "event_registrations",
      payment_id: "payments",
      refund_id: "refunds",
      poll_id: "polls",
    });
    for (const name of [
      "event_id",
      "session_id",
      "registration_id",
      "payment_id",
      "refund_id",
      "poll_id",
    ]) {
      expect(column(notifications, name)?.notNull).toBe(false);
    }
  });

  it("goes with the account, but outlives the thing it was about", () => {
    expect(deleteActions(notifications)).toEqual({
      user_id: "cascade",
      event_id: "set null",
      session_id: "set null",
      registration_id: "set null",
      payment_id: "set null",
      refund_id: "set null",
      poll_id: "set null",
    });
  });

  it("has an index for the list and a small one for the unread badge", () => {
    expect(notifications.indexes.map((i) => i.config.name).sort()).toEqual([
      "notifications_user_created_idx",
      "notifications_user_unread_idx",
    ]);
    const unread = notifications.indexes.find(
      (i) => i.config.name === "notifications_user_unread_idx",
    );
    expect(unread?.config.where).toBeDefined();
  });
});

describe("push_subscriptions", () => {
  it("has one row per device: the endpoint is unique", () => {
    expect(column(subscriptions, "endpoint")?.isUnique).toBe(true);
    expect(column(subscriptions, "endpoint")?.notNull).toBe(true);
  });

  it("keeps both keys the push service needs", () => {
    expect(column(subscriptions, "p256dh")?.notNull).toBe(true);
    expect(column(subscriptions, "auth")?.notNull).toBe(true);
  });

  it("marks a dead device with disabled_at instead of deleting the row", () => {
    expect(column(subscriptions, "disabled_at")?.notNull).toBe(false);
    expect(column(subscriptions, "last_used_at")?.notNull).toBe(false);
  });

  it("goes with the account", () => {
    expect(deleteActions(subscriptions)).toEqual({ user_id: "cascade" });
  });

  it("is indexed by user", () => {
    expect(subscriptions.indexes.map((i) => i.config.name)).toEqual([
      "push_subscriptions_user_idx",
    ]);
  });
});
