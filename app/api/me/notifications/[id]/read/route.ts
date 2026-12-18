import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { notificationIdParam } from "@/src/features/notifications";
import { notificationService } from "@/src/features/notifications/server";

// PATCH (no body): marks one notification read. 204. Reading one that is already read is fine. The
// row is found by the pair (user from the login, id from the URL), so nobody can touch another
// person's notification: someone else's id, or one that does not exist, is a 404.
export const PATCH = route<{ id: string }>(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { id } = parseInput(notificationIdParam, await params);
    await notificationService.markRead(id, currentUser);
    return noContent();
  },
);
