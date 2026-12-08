import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  plannableSessionListSchema,
  plannableSessionsQuery,
} from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";

// GET: the sessions the signed-in user can still plan. Only events they hold a ticket for that
// have not ended; only sessions that are not over; from today to one month ahead (UTC days).
//   no query   all of them
//   ?date=     the sessions starting on that day (400 when it is outside the window)
//   ?q=        search in title, speaker and hall, ignoring the date (not allowed with `date`)
// Each session says whether it is already in the user's agenda (`inAgenda`) and the user's own
// seat. Personal, so no shared cache may keep it.
export const GET = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, plannableSessionsQuery);
    const sessions = await agendaService.listPlannableSessions(
      query,
      currentUser,
    );
    return ok(plannableSessionListSchema.parse(sessions), {
      headers: PER_USER_HEADERS,
    });
  },
);
