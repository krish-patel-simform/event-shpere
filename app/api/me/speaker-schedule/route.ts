import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  speakerScheduleQuerySchema,
  speakerScheduleSchema,
} from "@/src/features/sessions";
import { speakerScheduleService } from "@/src/features/sessions/server";

// GET /api/me/speaker-schedule?date=2026-12-09[&scope=mine|programme]: the signed-in speaker's
// schedule for ONE IST day, earliest first.
//   scope=mine       (default) the sessions they present, scheduled or cancelled
//   scope=programme  also the other speakers' sessions of the events they speak at
// `date` is required (a real "yyyy-mm-dd"; anything else is a 400). A day with no sessions is an
// empty list. There is no id in the URL: whose schedule this is comes from the login, so a
// speaker can never read another's. SPEAKER_MANAGE_OWN is checked by the wrapper. Per person, so
// never cached.
export const GET = route(
  { permission: [PERMISSION.SPEAKER_MANAGE_OWN], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, speakerScheduleQuerySchema);
    const items = await speakerScheduleService.getDay(query, currentUser);
    return ok(speakerScheduleSchema.parse(items), {
      headers: PER_USER_HEADERS,
    });
  },
);
