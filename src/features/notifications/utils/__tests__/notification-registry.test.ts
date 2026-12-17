import {
  notificationTypeSchema,
  type NotificationType,
} from "../../schemas/notification.schema";
import { NOTIFICATION_PREFERENCES } from "../notification-preferences";
import {
  channelsFor,
  NOTIFICATION_TYPE_LABELS,
  type NotificationChannel,
} from "../notification-registry";
import { NOTIFICATION_TYPE_META } from "../notification-types";

// The situation matrix of docs/notifications-plan.md, section 2, one row per test.
describe("channelsFor", () => {
  it.each<[NotificationType, NotificationChannel[]]>([
    ["password_changed", ["in_app", "email"]],
    ["registration_confirmed", ["in_app", "push", "email"]],
    ["payment_failed", ["in_app", "push"]],
    ["refund_processed", ["in_app", "email"]],
    ["registration_cancelled", ["in_app", "push"]],
    ["checked_in", ["in_app", "push"]],
    ["event_cancelled", ["in_app", "push", "email"]],
    ["session_updated", ["in_app", "push"]],
    ["session_cancelled", ["in_app", "push"]],
    ["announcement", ["in_app", "push"]],
    ["poll_opened", ["in_app", "push"]],
  ])("%s uses %j", (type, channels) => {
    expect(channelsFor(type)).toEqual(channels);
  });

  it("also emails an URGENT announcement", () => {
    expect(channelsFor("announcement", { isUrgent: true })).toEqual([
      "in_app",
      "push",
      "email",
    ]);
  });

  it("ignores urgent on every other type", () => {
    expect(channelsFor("session_updated", { isUrgent: true })).toEqual([
      "in_app",
      "push",
    ]);
    expect(channelsFor("poll_opened", { isUrgent: true })).toEqual([
      "in_app",
      "push",
    ]);
  });

  it("always includes in-app: the row is the in-app notification", () => {
    for (const type of notificationTypeSchema.options) {
      expect(channelsFor(type)).toContain("in_app");
    }
  });

  it("does not change the table between calls", () => {
    channelsFor("announcement", { isUrgent: true });
    expect(channelsFor("announcement")).toEqual(["in_app", "push"]);
  });
});

describe("the per-type tables", () => {
  it("name and style every type of the enum", () => {
    for (const type of notificationTypeSchema.options) {
      expect(NOTIFICATION_TYPE_LABELS[type]).toBeTruthy();
      expect(NOTIFICATION_TYPE_META[type]).toBeDefined();
    }
  });

  it("make the preferences card show what the matrix really sends", () => {
    const row = (id: string) =>
      NOTIFICATION_PREFERENCES.find((preference) => preference.id === id);
    expect(NOTIFICATION_PREFERENCES).toHaveLength(
      notificationTypeSchema.options.length,
    );
    expect(row("registration_confirmed")).toMatchObject({
      email: true,
      push: true,
    });
    expect(row("password_changed")).toMatchObject({ email: true, push: false });
    expect(row("session_updated")).toMatchObject({ email: false, push: true });
  });
});
