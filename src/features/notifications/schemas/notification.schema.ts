import { z } from "zod";
import { notificationTypeEnum } from "../../../db/schemas";

// The notifications API's contract: what each route accepts and answers. The server validates
// every request with these, and the client parses every response with them.

/** Every kind of notification: the values of the database enum (the single list). */
export const notificationTypeSchema = z.enum(notificationTypeEnum.enumValues);
export type NotificationType = z.infer<typeof notificationTypeSchema>;

/**
 * A tab of the filter: everything, only what is unread, or one type. There is no separate
 * "category": the type IS the topic.
 */
export const notificationFilterSchema = z.union([
  z.enum(["all", "unread"]),
  notificationTypeSchema,
]);
export type NotificationFilter = z.infer<typeof notificationFilterSchema>;

/** The page sizes the list offers; the first is the default. */
export const NOTIFICATION_PAGE_SIZES = [10, 25, 50] as const;

//* GET /api/me/notifications?filter=&page=&pageSize=
export const notificationListQuery = z.object({
  filter: notificationFilterSchema.default("all"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine(
      (size) => NOTIFICATION_PAGE_SIZES.some((allowed) => allowed === size),
      {
        message: "Page size must be 10, 25 or 50",
      },
    )
    .default(NOTIFICATION_PAGE_SIZES[0]),
});
export type NotificationListQuery = z.infer<typeof notificationListQuery>;

//* [id] routes: a uuid, so a malformed id is a 400 and never reaches Postgres.
export const notificationIdParam = z.object({
  id: z.uuid("Notification id must be a valid id"),
});

/** An in-app path with the link text. The server builds it from the type and the linked row. */
export const notificationActionSchema = z.object({
  label: z.string().min(1),
  href: z.string().startsWith("/"),
});
export type NotificationAction = z.infer<typeof notificationActionSchema>;

/** One notification as the page shows it. Never a raw row. */
export const notificationSchema = z.object({
  id: z.uuid(),
  type: notificationTypeSchema,
  /** The bold first sentence ("You're registered for Cloud Native Day."). */
  title: z.string().min(1),
  /** The rest of the message; empty when there is none. */
  body: z.string(),
  /** ISO 8601, UTC. */
  createdAt: z.iso.datetime(),
  /** null = unread. */
  readAt: z.iso.datetime().nullable(),
  /** Only an announcement can be urgent. */
  isUrgent: z.boolean(),
  /** Where "Open" goes; absent when the thing it was about is gone. */
  action: notificationActionSchema.optional(),
});
export type NotificationDto = z.infer<typeof notificationSchema>;
export const notificationListSchema = z.array(notificationSchema);

//* GET /api/me/notifications/stream (Server-Sent Events): one `notification` event per new
// notification. The same DTO the list returns, and the unread count right after it, so the badge
// changes without a second request.
export const notificationStreamEventSchema = z.object({
  notification: notificationSchema,
  unreadCount: z.number().int().min(0),
});
export type NotificationStreamEvent = z.infer<
  typeof notificationStreamEventSchema
>;

//* GET /api/me/notifications/unread-count
export const unreadCountSchema = z.object({
  count: z.number().int().min(0),
});
export type UnreadCountDto = z.infer<typeof unreadCountSchema>;

//* POST /api/me/notifications/read-all
export const readAllResultSchema = z.object({
  updated: z.number().int().min(0),
});
export type ReadAllResultDto = z.infer<typeof readAllResultSchema>;
