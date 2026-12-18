import {
  notificationTypeSchema,
  type NotificationType,
} from "../../schemas/notification.schema";
import {
  channelsFor,
  NOTIFICATION_TYPE_LABELS,
  type NotificationChannel,
} from "../notification-registry";
import { NOTIFICATION_TYPE_META } from "../notification-types";

// The situation matrix of docs/notifications-plan.md, section 2, one row per test. Email is built
// ONLY for an urgent announcement so far (decision 2026-12-18): password_changed,
// registration_confirmed, refund_processed and event_cancelled are in the matrix with email but
// are not emailed yet.
describe("channelsFor", () => {
  it.each<[NotificationType, NotificationChannel[]]>([
    ["password_changed", ["in_app"]],
    ["registration_confirmed", ["in_app", "push"]],
    ["payment_failed", ["in_app", "push"]],
    ["refund_processed", ["in_app"]],
    ["registration_cancelled", ["in_app", "push"]],
    ["checked_in", ["in_app", "push"]],
    ["event_cancelled", ["in_app", "push"]],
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

  it("emails nothing else for now: an urgent announcement is the only email", () => {
    const emailed = notificationTypeSchema.options.filter(
      (type) =>
        channelsFor(type, { isUrgent: true }).includes("email") ||
        channelsFor(type).includes("email"),
    );

    expect(emailed).toEqual(["announcement"]);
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
});
