import type { NotificationDto } from "../schemas/notification.schema";

/** Unread = never read. The list, the badge and the row all use this one rule. */
export function isUnread(notification: NotificationDto): boolean {
  return notification.readAt === null;
}
