import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  created,
  ok,
  parseBody,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  addToAgendaBody,
  agendaDateQuery,
  agendaItemListSchema,
  agendaItemSchema,
} from "@/src/features/agenda";
import { agendaService } from "@/src/features/agenda/server";

// GET: the signed-in user's agenda across every event, in agenda order (a clash group's first
// choice first): one IST day with `?date=2026-12-09`, the whole agenda without it. There is no
// user id anywhere in the URL or the query: whose agenda this is comes from the login, so nobody
// can read someone else's. It is personal, so no shared cache may keep it.
export const GET = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, agendaDateQuery);
    const items = await agendaService.listAgenda(query, currentUser);
    return ok(agendaItemListSchema.parse(items), {
      headers: PER_USER_HEADERS,
    });
  },
);

// POST { sessionId }: plan a session. 201 with the agenda item, or 200 when it was already there
// (adding twice is not an error). The person must hold a seat in the session: 409
// SESSION_REGISTRATION_REQUIRED otherwise (book first, then add; booking needs the event's ticket,
// so the event is covered). Remove and reorder need the same seat. A draft session or event is a
// 404. 409 SESSION_CANCELLED for a cancelled session or event, 409 SESSION_OVER once the session
// (or its event) is over.
export const POST = route(
  { permission: [PERMISSION.SCHEDULE_MANAGE], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const { sessionId } = await parseBody(req, addToAgendaBody);
    const { item, created: isNew } = await agendaService.addToAgenda(
      sessionId,
      currentUser,
    );
    const body = agendaItemSchema.parse(item);
    return isNew ? created(body) : ok(body, { headers: PER_USER_HEADERS });
  },
);
