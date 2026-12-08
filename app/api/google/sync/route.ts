import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { syncResultSchema } from "@/src/features/calendar";
import { calendarService } from "@/src/features/calendar/server";

// POST (no body): make the signed-in user's Google Calendar match their agenda. The first choice
// of every clash group that is not over is created or updated there; a session that is no longer
// a first choice (removed, made a backup, cancelled) is deleted from it. Answers
// { created, updated, removed, failed }: `failed` sessions were refused by Google, the rest went
// through, and asking again retries them. 409 GOOGLE_NOT_CONNECTED, 409 GOOGLE_RECONNECT_REQUIRED
// (Google no longer accepts the token: connect again), 409 SYNC_IN_PROGRESS (a second click while
// one is running), 503 GOOGLE_UNAVAILABLE. Whose calendar this is comes from the login.
export const POST = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ currentUser }) => {
    const result = await calendarService.syncAgenda(currentUser);
    return ok(syncResultSchema.parse(result), { headers: PER_USER_HEADERS });
  },
);
