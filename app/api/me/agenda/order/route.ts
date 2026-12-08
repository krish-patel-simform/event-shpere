import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import { agendaItemListSchema, reorderAgendaBody } from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";

// PUT { sessionIds }: rank ONE clash group (sessions that overlap). The first id becomes the first
// choice. Ids only: the server assigns the positions 1..n in one transaction, so a client can never
// send a position. 200 with the group in its new order. 404 when a session is not in the caller's
// agenda; 409 NOT_A_CLASH_GROUP when the ids are not exactly one group of overlapping sessions;
// 409 EVENT_ENDED once the event has ended.
export const PUT = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const { sessionIds } = await parseBody(req, reorderAgendaBody);
    const items = await agendaService.reorderAgenda(sessionIds, currentUser);
    return ok(agendaItemListSchema.parse(items), {
      headers: PER_USER_HEADERS,
    });
  },
);
