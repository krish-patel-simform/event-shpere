import { z } from "zod";
import { deadLetterErrorCodeSchema } from "./notification-job.schema";
import { notificationTypeSchema } from "./notification.schema";

// The admin API of the notification dead letter queues (in-app and push): notifications that
// failed every attempt. Every shape here is ids, a type, a code and numbers. There is NO title,
// body, address or endpoint, on purpose: they are not in the queue, and the DTO never reads them.

/** The channels that have a dead letter queue in this module. Email has its own screen. */
export const notificationDeadLetterChannels = ["in_app", "push"] as const;
export const notificationDeadLetterChannelSchema = z.enum(
  notificationDeadLetterChannels,
);

//* GET /api/admin/notification-dead-letters?channel=&page=&pageSize=
export const getNotificationDeadLettersQuerySchema = z.object({
  /** Leave out to see both channels, newest first. */
  channel: notificationDeadLetterChannelSchema.optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
export type GetNotificationDeadLettersQuery = z.infer<
  typeof getNotificationDeadLettersQuerySchema
>;

//* /api/admin/notification-dead-letters/[channel]/[notificationId]: a dead letter is identified by
// its channel (each channel has its own queue) and the notification it is for. Both are checked
// before anything reaches Redis.
export const notificationDeadLetterParamSchema = z.object({
  channel: notificationDeadLetterChannelSchema,
  notificationId: z.uuid("Notification id must be a valid id"),
});
export type NotificationDeadLetterParam = z.infer<
  typeof notificationDeadLetterParamSchema
>;

export const notificationDeadLetterSchema = z.object({
  channel: notificationDeadLetterChannelSchema,
  notificationId: z.uuid(),
  /** The kind of notification, or null when the notification no longer exists in Postgres. */
  type: notificationTypeSchema.nullable(),
  /** A short code from a closed list, never the raw error message. */
  errorCode: deadLetterErrorCodeSchema,
  /** How many times the last run tried (a manual retry is one attempt). */
  attempts: z.number().int().min(1),
  failedAt: z.iso.datetime(),
  /** When the cleanup removes it: a dead letter does not wait forever. */
  expiresAt: z.iso.datetime(),
});
export type NotificationDeadLetterDto = z.infer<
  typeof notificationDeadLetterSchema
>;
export const getNotificationDeadLettersResponseSchema = z.array(
  notificationDeadLetterSchema,
);

//* POST /api/admin/notification-dead-letters/[channel]/[notificationId]/retry
export const retryNotificationDeadLetterResponseSchema = z.object({
  channel: notificationDeadLetterChannelSchema,
  notificationId: z.uuid(),
  status: z.literal("retrying"),
});
export type RetryNotificationDeadLetterDto = z.infer<
  typeof retryNotificationDeadLetterResponseSchema
>;
