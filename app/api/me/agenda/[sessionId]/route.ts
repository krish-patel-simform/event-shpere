import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { agendaSessionParam } from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";

// DELETE: take one session out of the signed-in user's agenda. 204 with no body. The row is found
// by the pair (user from the login, session from the URL), so nobody can remove another person's
// item; a session that is not in the caller's agenda is a 404. 409 EVENT_ENDED once the event has
// ended (the agenda is then kept for reference).
export const DELETE = route<{ sessionId: string }>(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { sessionId } = parseInput(agendaSessionParam, await params);
    await agendaService.removeFromAgenda(sessionId, currentUser);
    return noContent();
  },
);
