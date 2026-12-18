import type { NotificationType } from "../schemas/notification.schema";

// Pure (no icons, no React, no database): the server uses it to decide the channels, the client
// for the text of a type. The icons and colours are in notification-types.ts (client only).

export const notificationChannels = ["in_app", "push", "email"] as const;
export type NotificationChannel = (typeof notificationChannels)[number];

/**
 * The situation matrix (docs/notifications-plan.md, section 2): which channels each type uses.
 * The channels are fixed by the product, not chosen by the person. In-app is on for every type:
 * the row IS the in-app notification. An announcement also goes by email when it is urgent: that
 * one is decided by `channelsFor`, not by this table.
 */
const CHANNELS_BY_TYPE: Record<
  NotificationType,
  readonly NotificationChannel[]
> = {
  // Email is built ONLY for an urgent announcement so far (see `channelsFor`). The matrix in
  // docs/notifications-plan.md also gives email to password_changed, registration_confirmed,
  // refund_processed and event_cancelled; they are listed WITHOUT it here until that is built
  // (decision 2026-12-18), so nothing emails them. Add "email" back to a row to switch it on.
  password_changed: ["in_app"],
  registration_confirmed: ["in_app", "push"],
  payment_failed: ["in_app", "push"],
  refund_processed: ["in_app"],
  registration_cancelled: ["in_app", "push"],
  checked_in: ["in_app", "push"],
  event_cancelled: ["in_app", "push"],
  session_updated: ["in_app", "push"],
  session_cancelled: ["in_app", "push"],
  announcement: ["in_app", "push"],
  poll_opened: ["in_app", "push"],
};

/** The channels one notification is delivered on. */
export function channelsFor(
  type: NotificationType,
  { isUrgent = false }: { isUrgent?: boolean } = {},
): NotificationChannel[] {
  const channels = [...CHANNELS_BY_TYPE[type]];
  if (type === "announcement" && isUrgent) channels.push("email");
  return channels;
}

/** The name of a type, for the filter and for screen readers. */
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  password_changed: "Password changed",
  registration_confirmed: "Registration confirmed",
  payment_failed: "Payment failed",
  refund_processed: "Refund processed",
  registration_cancelled: "Registration cancelled",
  checked_in: "Checked in",
  event_cancelled: "Event cancelled",
  session_updated: "Session updated",
  session_cancelled: "Session cancelled",
  announcement: "Announcement",
  poll_opened: "Poll opened",
};
