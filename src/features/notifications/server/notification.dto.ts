import "server-only";
import type { NotificationDto } from "../schemas/notification.schema";
import { notificationAction } from "../utils/notification-action";
import type { NotificationRow } from "./notification.repository";

/**
 * A row as the page needs it. Only what the person may see: no user id, no foreign key ids, no
 * push state. The "Open" link is worked out here from the type and the linked row.
 */
export function toNotificationDto(row: NotificationRow): NotificationDto {
  const source = {
    type: row.type,
    eventId: row.eventId,
    eventSlug: row.eventSlug,
    paymentId: row.paymentId,
    refundId: row.refundId,
    pollId: row.pollId,
  };
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body ?? "",
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt ? row.readAt.toISOString() : null,
    isUrgent: row.isUrgent,
    action: notificationAction(source),
  };
}
