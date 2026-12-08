import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, route } from "@/src/core/http";
import { calendarService } from "@/src/features/calendar/server";

// DELETE: disconnect the signed-in user's Google Calendar. 204 with no body, also when there was
// no connection (nothing to remove is not an error). Google is told to forget the token, then our
// rows go; events already in the person's Google Calendar stay there (remove them first with
// DELETE /api/google/events).
export const DELETE = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ currentUser }) => {
    await calendarService.disconnect(currentUser);
    return noContent();
  },
);
