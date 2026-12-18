import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { pushDeviceIdParam } from "@/src/features/notifications";
import { pushSubscriptionService } from "@/src/features/notifications/server";

// DELETE (no body): removes one of the signed-in person's own push devices. 204. The row is found
// by the pair (user from the login, id from the URL), so nobody can remove another person's
// device: someone else's id, or one that does not exist, is a 404.
export const DELETE = route<{ id: string }>(
  { permission: [PERMISSION.NOTIFICATION_VIEW], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { id } = parseInput(pushDeviceIdParam, await params);
    await pushSubscriptionService.remove(id, currentUser);
    return noContent();
  },
);
