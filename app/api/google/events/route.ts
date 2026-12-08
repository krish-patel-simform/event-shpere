import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { removeEventsResultSchema } from "@/src/features/calendar";
import { calendarService } from "@/src/features/calendar/server";

// DELETE: remove from Google every event EventSphere created for the signed-in user, and forget
// them. The agenda itself is not touched, and the Google connection stays. Answers
// { removed, failed }: an event whose delete failed stays tracked, so asking again retries it.
// Same 409 / 503 answers as POST /api/google/sync.
export const DELETE = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ currentUser }) => {
    const result = await calendarService.removeSyncedEvents(currentUser);
    return ok(removeEventsResultSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
