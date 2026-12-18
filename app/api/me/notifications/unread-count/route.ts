import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { unreadCountSchema } from "@/src/features/notifications";
import { notificationService } from "@/src/features/notifications/server";

// GET: how many notifications the signed-in user has not read (the badge). One small count, so
// the shell can ask for it on every page.
export const GET = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-read" },
  async ({ currentUser }) => {
    const result = await notificationService.unreadCount(currentUser);
    return ok(unreadCountSchema.parse(result), { headers: PER_USER_HEADERS });
  },
);
