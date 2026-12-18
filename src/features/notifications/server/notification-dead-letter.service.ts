import "server-only";
import { ConflictError, NotFoundError } from "../../../core/http/errors";
import type { PageMeta } from "../../../core/http/response";
import type {
  GetNotificationDeadLettersQuery,
  NotificationDeadLetterDto,
  NotificationDeadLetterParam,
  RetryNotificationDeadLetterDto,
} from "../schemas/notification-dead-letter.schema";
import { toNotificationDeadLetterDto } from "./notification-dead-letter.dto";
import {
  notificationDeadLetterRepository,
  type NotificationDeadLetterRepository,
} from "./notification-dead-letter.repository";
import {
  notificationRepository,
  type NotificationRepository,
} from "./notification.repository";

/**
 * The admin's side of the in-app and push dead letter queues: look at the notifications that
 * failed every attempt, retry one by hand (as often as needed), or discard it.
 */
export function createNotificationDeadLetterService(
  deadLetters: NotificationDeadLetterRepository,
  notifications: Pick<NotificationRepository, "findTypes">,
) {
  return {
    async list(
      query: GetNotificationDeadLettersQuery,
    ): Promise<{ items: NotificationDeadLetterDto[]; meta: PageMeta }> {
      const { records, total } = await deadLetters.findPage(
        query.page,
        query.pageSize,
        query.channel,
      );
      // One query for the whole page: only the TYPE of each notification, never its content.
      const types = await notifications.findTypes(
        records.map((record) => record.notificationId),
      );
      return {
        items: records.map((record) =>
          toNotificationDeadLetterDto(record, types.get(record.notificationId)),
        ),
        meta: { page: query.page, pageSize: query.pageSize, total },
      };
    },

    /**
     * A manual retry. The notification goes back into its channel's queue with one attempt (the
     * worker reads its content from Postgres again). If that attempt fails, the worker puts it
     * back here and the admin can retry again (after fixing the cause) or discard it. If it
     * succeeds, nothing is left anywhere.
     *
     * 409 NOTIFICATION_NOT_FOUND when the notification was deleted since: there is nothing to
     * deliver, so nothing is queued and the entry stays (the admin can discard it).
     */
    async retry({
      channel,
      notificationId,
    }: NotificationDeadLetterParam): Promise<RetryNotificationDeadLetterDto> {
      const record = await deadLetters.findOne(channel, notificationId);
      if (!record) throw notInQueue();
      const types = await notifications.findTypes([notificationId]);
      if (!types.has(notificationId)) {
        throw new ConflictError(
          "NOTIFICATION_NOT_FOUND",
          "This notification no longer exists, so there is nothing to deliver. Discard it.",
        );
      }
      // Queue the retry BEFORE removing the entry: a failure in between leaves the entry (the
      // admin can try again; the fixed job id stops a duplicate) instead of losing the delivery.
      await deadLetters.enqueueRetry(channel, notificationId);
      await deadLetters.remove(channel, notificationId);
      return { channel, notificationId, status: "retrying" };
    },

    async discard({
      channel,
      notificationId,
    }: NotificationDeadLetterParam): Promise<void> {
      if (!(await deadLetters.findOne(channel, notificationId))) {
        throw notInQueue();
      }
      await deadLetters.remove(channel, notificationId);
    },
  };
}

const notInQueue = () =>
  new NotFoundError("This notification is not in the dead letter queue");

export const notificationDeadLetterService =
  createNotificationDeadLetterService(
    notificationDeadLetterRepository,
    notificationRepository,
  );
export type NotificationDeadLetterService =
  typeof notificationDeadLetterService;
