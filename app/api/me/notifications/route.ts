import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  notificationListQuery,
  notificationListSchema,
} from "@/src/features/notifications";
import { notificationService } from "@/src/features/notifications/server";

// GET: one page of the signed-in user's notifications, newest first.
// `?filter=all|unread|<a notification type>&page=1&pageSize=10|25|50`. There is no user id
// anywhere in the URL or the query: whose notifications these are comes from the login, so nobody
// can read someone else's. They are personal, so no shared cache may keep them.
export const GET = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, notificationListQuery);
    const { items, meta } = await notificationService.listMine(
      query,
      currentUser,
    );
    return paginated(notificationListSchema.parse(items), meta, {
      headers: PER_USER_HEADERS,
    });
  },
);
