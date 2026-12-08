import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { connectUrlSchema } from "@/src/features/calendar";
import { calendarService } from "@/src/features/calendar/server";

// POST (no body): start connecting the signed-in user's Google Calendar. Answers { url }, the
// Google consent page; the browser goes there. It is a POST, not a redirecting GET, so the app's
// normal API call can renew an expired login first and the cross-site check applies. Google then
// sends the person to GET /api/google/callback. Nothing in the answer is a secret: the secrets
// of the attempt stay in Redis.
export const POST = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ currentUser }) => {
    const result = await calendarService.startConnect(currentUser);
    return ok(connectUrlSchema.parse(result), { headers: PER_USER_HEADERS });
  },
);
