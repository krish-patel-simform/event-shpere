/** Page paths of the notifications feature, so a route is renamed in one place (like AUTH_ROUTES). */
export const NOTIFICATION_ROUTES = {
  /** The notification center, the same page for every role. */
  list: "/notifications",
  /** The admin's list of in-app and push notifications that could not be delivered. */
  failures: "/admin/notification-failures",
} as const;
