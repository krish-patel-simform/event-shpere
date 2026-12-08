import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { calendarStatusSchema } from "@/src/features/calendar";
import { calendarService } from "@/src/features/calendar/server";

// GET: is the signed-in user's Google Calendar connected, as which account, and is auto sync on.
// Never returns a token. It is personal, so no shared cache may keep it.
export const GET = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-read" },
  async ({ currentUser }) => {
    const status = await calendarService.getStatus(currentUser);
    return ok(calendarStatusSchema.parse(status), {
      headers: PER_USER_HEADERS,
    });
  },
);
