// Calls to the notifications API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. Every answer is parsed with the same Zod schema
// the server responds with. No request sends a user id: "me" is always the login (httpOnly cookie).
import {
  apiRequest,
  apiRequestPage,
  type PageMeta,
} from "../../../core/api-client/base-api.service";
import {
  notificationListSchema,
  readAllResultSchema,
  unreadCountSchema,
  type NotificationDto,
  type NotificationListQuery,
  type ReadAllResultDto,
  type UnreadCountDto,
} from "../schemas/notification.schema";

const URL_BASE = "/me/notifications";

export const notificationApiService = {
  /** One page of the person's notifications, newest first, with the total for the tab. */
  listMine(
    query: NotificationListQuery,
  ): Promise<{ items: NotificationDto[]; meta: PageMeta }> {
    return apiRequestPage(
      {
        method: "GET",
        url: URL_BASE,
        params: {
          filter: query.filter,
          page: query.page,
          pageSize: query.pageSize,
        },
      },
      notificationListSchema,
    );
  },

  /** The number on the badge. */
  getUnreadCount(): Promise<UnreadCountDto> {
    return apiRequest(
      { method: "GET", url: `${URL_BASE}/unread-count` },
      unreadCountSchema,
    );
  },

  /** Marks one notification read. A notification that is not the person's is a 404. */
  markRead(id: string): Promise<void> {
    return apiRequest({
      method: "PATCH",
      url: `${URL_BASE}/${encodeURIComponent(id)}/read`,
    });
  },

  /** Marks all the person's unread notifications read. */
  markAllRead(): Promise<ReadAllResultDto> {
    return apiRequest(
      { method: "POST", url: `${URL_BASE}/read-all` },
      readAllResultSchema,
    );
  },
};
