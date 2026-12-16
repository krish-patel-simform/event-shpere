import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  speakerScheduleDaysQuerySchema,
  speakerScheduleDaysSchema,
} from "@/src/features/sessions";
import { speakerScheduleService } from "@/src/features/sessions/server";

// GET /api/me/speaker-schedule/days[?scope=mine|programme]: the IST days that have a session, with
// how many, oldest first: the dots on the schedule's calendar. Not limited to a range (a speaker's
// schedule is small). No id in the URL: the login decides whose days these are. Per person, so
// never cached.
export const GET = route(
  { permission: [PERMISSION.SPEAKER_MANAGE_OWN], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, speakerScheduleDaysQuerySchema);
    const days = await speakerScheduleService.listDays(query, currentUser);
    return ok(speakerScheduleDaysSchema.parse(days), {
      headers: PER_USER_HEADERS,
    });
  },
);
