import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, route } from "@/src/core/http";
import {
  notificationDeadLetterParamSchema,
  retryNotificationDeadLetterResponseSchema,
} from "@/src/features/notifications";
import { notificationDeadLetterService } from "@/src/features/notifications/server";

// A manual retry: the delivery goes back into its channel's queue with a single attempt, under
// the same job id (a double click queues once). If it fails again it returns to the dead letter
// queue. No body. 404 if it is not in the queue, 409 if the notification was deleted. The answer
// says it was queued, not that it was delivered.
export const POST = route<{ channel: string; notificationId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.NOTIFICATION_FAILURE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ params }) => {
    const target = parseInput(notificationDeadLetterParamSchema, await params);
    const result = await notificationDeadLetterService.retry(target);
    return ok(retryNotificationDeadLetterResponseSchema.parse(result));
  },
);
