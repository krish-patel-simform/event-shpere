import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { notificationDeadLetterParamSchema } from "@/src/features/notifications";
import { notificationDeadLetterService } from "@/src/features/notifications/server";

// The admin gives up on this delivery and removes it from the dead letter queue (204). The
// notification itself stays in the person's inbox. 404 if it is not in that queue.
export const DELETE = route<{ channel: string; notificationId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.NOTIFICATION_FAILURE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ params }) => {
    const target = parseInput(notificationDeadLetterParamSchema, await params);
    await notificationDeadLetterService.discard(target);
    return noContent();
  },
);
