// Calls to the admin notification dead letter API, built on the shared axios instance. React Query
// hooks (../hooks) wrap these; components use the hooks.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  getNotificationDeadLettersResponseSchema,
  retryNotificationDeadLetterResponseSchema,
  type GetNotificationDeadLettersQuery,
  type NotificationDeadLetterParam,
  type RetryNotificationDeadLetterDto,
} from "../schemas/notification-dead-letter.schema";

export type ListNotificationDeadLettersParams = Pick<
  GetNotificationDeadLettersQuery,
  "pageSize" | "channel"
> &
  Partial<Pick<GetNotificationDeadLettersQuery, "page">>;

const url = ({ channel, notificationId }: NotificationDeadLetterParam) =>
  `/admin/notification-dead-letters/${channel}/${encodeURIComponent(notificationId)}`;

export const notificationDeadLetterApiService = {
  /** One page of the notifications that failed all their attempts, newest first. */
  list({ page = 1, pageSize, channel }: ListNotificationDeadLettersParams) {
    return apiRequestPage(
      {
        method: "GET",
        url: "/admin/notification-dead-letters",
        params: { page, pageSize, ...(channel ? { channel } : {}) },
      },
      getNotificationDeadLettersResponseSchema,
    );
  },

  /**
   * Queues the delivery again with one attempt. The answer only says it was queued, not that it
   * was delivered: if it fails again it comes back to the list. 404 if it is no longer in the
   * queue, 409 if the notification was deleted.
   */
  retry(
    target: NotificationDeadLetterParam,
  ): Promise<RetryNotificationDeadLetterDto> {
    return apiRequest(
      { method: "POST", url: `${url(target)}/retry` },
      retryNotificationDeadLetterResponseSchema,
    );
  },

  /** Gives up on the delivery and removes it from the queue (204, no body). */
  discard(target: NotificationDeadLetterParam): Promise<void> {
    return apiRequest({ method: "DELETE", url: url(target) });
  },
};
