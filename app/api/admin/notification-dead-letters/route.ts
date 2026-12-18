import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  getNotificationDeadLettersQuerySchema,
  getNotificationDeadLettersResponseSchema,
} from "@/src/features/notifications";
import { notificationDeadLetterService } from "@/src/features/notifications/server";

// The in-app and push notifications that failed all their attempts (the dead letter queues),
// newest first; `?channel=in_app|push` shows one queue. Admin only (NOTIFICATION_FAILURE_MANAGE).
// A row is ids, the type, a code and numbers: never a title, body, address or endpoint. Admin-only,
// so no cache may keep the answer.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.NOTIFICATION_FAILURE_MANAGE],
    rateLimit: "user-read",
  },
  async ({ req }) => {
    const query = parseQuery(req, getNotificationDeadLettersQuerySchema);
    const { items, meta } = await notificationDeadLetterService.list(query);
    return paginated(
      getNotificationDeadLettersResponseSchema.parse(items),
      meta,
      { headers: PER_USER_HEADERS },
    );
  },
);
