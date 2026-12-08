import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { agendaSessionParam } from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";
import { calendarService } from "@/src/features/calendar/server";

// DELETE: take one session out of the signed-in user's agenda. 204 with no body. The row is found
// by the pair (user from the login, session from the URL), so nobody can remove another person's
// item; a session that is not in the caller's agenda is a 404. 409 EVENT_ENDED once the event has
// ended (the agenda is then kept for reference).
//
// Then the session's event is deleted from the person's Google Calendar too, when we put it there
// (found by the same user + session pair). That is best effort and never fails this request: if
// Google is down, the next Sync removes it. The two features are joined here, not inside the
// agenda service, because the calendar feature already depends on the agenda one.
export const DELETE = route<{ sessionId: string }>(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { sessionId } = parseInput(agendaSessionParam, await params);
    await agendaService.removeFromAgenda(sessionId, currentUser);
    await calendarService.removeSessionEvents(currentUser, [sessionId]);
    return noContent();
  },
);
