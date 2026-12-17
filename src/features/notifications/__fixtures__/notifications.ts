import type { NotificationDto } from "../schemas/notification.schema";

// Notifications for tests. Not used by the app. Written against NOW so grouping is stable.
export const NOW = "2026-10-27T12:00:00Z";

/** Unread, today (2 hours ago). */
export const registrationConfirmed: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01",
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "Your ticket is ready.",
  createdAt: "2026-10-27T10:00:00Z",
  readAt: null,
  isUrgent: false,
  action: {
    label: "View ticket",
    href: "/my-tickets/8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  },
};

/** Unread, today (2 hours ago), urgent. */
export const urgentAnnouncement: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02",
  type: "announcement",
  title: "Doors open an hour early.",
  body: "",
  createdAt: "2026-10-27T09:30:00Z",
  readAt: null,
  isUrgent: true,
  action: { label: "View event", href: "/events/cloud-native-day" },
};

/** Read, yesterday. No link: nothing to open. */
export const passwordChanged: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d03",
  type: "password_changed",
  title: "Your password was changed.",
  body: "If this was not you, reset it now.",
  createdAt: "2026-10-26T16:20:00Z",
  readAt: "2026-10-26T18:00:00Z",
  isUrgent: false,
};

/** Read, 5 days ago (this week). */
export const sessionUpdated: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d04",
  type: "session_updated",
  title: "A session moved to Hall B.",
  body: "",
  createdAt: "2026-10-22T14:30:00Z",
  readAt: "2026-10-22T15:00:00Z",
  isUrgent: false,
  action: { label: "View agenda", href: "/my-agenda" },
};

/** Read, 13 days ago (earlier). */
export const refundProcessed: NotificationDto = {
  id: "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d05",
  type: "refund_processed",
  title: "Your refund was processed.",
  body: "",
  createdAt: "2026-10-14T09:12:00Z",
  readAt: "2026-10-14T09:30:00Z",
  isUrgent: false,
};

/** Deliberately not in date order, to prove the list sorts. */
export const allNotifications: NotificationDto[] = [
  passwordChanged,
  refundProcessed,
  registrationConfirmed,
  sessionUpdated,
  urgentAnnouncement,
];
