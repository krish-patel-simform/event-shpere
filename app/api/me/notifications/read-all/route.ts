import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, route } from "@/src/core/http";
import { readAllResultSchema } from "@/src/features/notifications";
import { notificationService } from "@/src/features/notifications/server";

// POST (no body): marks every unread notification of the signed-in user read. Answers how many
// changed (0 is fine: asking twice is not an error). Only the caller's own rows are touched.
export const POST = route(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-write" },
  async ({ currentUser }) => {
    const result = await notificationService.markAllRead(currentUser);
    return ok(readAllResultSchema.parse(result));
  },
);
