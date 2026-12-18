import "server-only";
import { NOTIFICATION_DEAD_LETTER_RETENTION_MS } from "../constants";
import type { NotificationDeadLetterDto } from "../schemas/notification-dead-letter.schema";
import type { NotificationType } from "../schemas/notification.schema";
import type { NotificationDeadLetterRecord } from "./notification-dead-letter.repository";

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * One dead letter as the admin sees it. It names every field it copies, so nothing else (a
 * future field in the stored envelope, anything from the notification row) can reach the answer.
 * `type` comes from Postgres by id (null when the notification was deleted); there is no title or
 * body here, and none is read.
 */
export function toNotificationDeadLetterDto(
  record: NotificationDeadLetterRecord,
  type: NotificationType | undefined,
): NotificationDeadLetterDto {
  return {
    channel: record.channel,
    notificationId: record.notificationId,
    type: type ?? null,
    errorCode: record.errorCode,
    attempts: record.attempts,
    failedAt: iso(record.failedAt),
    expiresAt: iso(record.failedAt + NOTIFICATION_DEAD_LETTER_RETENTION_MS),
  };
}
