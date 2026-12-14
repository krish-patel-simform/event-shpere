import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  adminSessionsMetaSchema,
  adminSessionsResponseSchema,
  listAdminSessionsQuerySchema,
} from "@/src/features/sessions";
import { adminSessionService } from "@/src/features/sessions/server";

// GET /api/admin/sessions: every session of every event, one page, for the admin's "Manage
// sessions". Read-only: there is no write route here, the admin opens a session's own page.
// The query follows the page's controls:
//   ?status=all|scheduled|draft|cancelled|past   (the tab; default all)
//   ?search=...                                  (title contains, ignoring case)
//   ?eventId=<uuid>   ?organizerId=<uuid>        (organizer_profiles.id)
//   ?mode=in_person|online|hybrid   ?type=talk|workshop|panel|keynote
//   ?page=1&pageSize=10                          (pageSize 1 to 50)
// The meta also carries the count of each tab. (The choices of the Event and Organizer selects come
// from GET /api/me/events and GET /api/admin/organizers, not from here.)
// EVENT_MANAGE_ALL is checked by the wrapper (and again by the service). It lists everyone's
// sessions, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.EVENT_MANAGE_ALL],
    rateLimit: "user-read",
  },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, listAdminSessionsQuerySchema);
    const { items, meta } = await adminSessionService.listSessions(
      query,
      currentUser,
    );
    return paginated(
      adminSessionsResponseSchema.parse(items),
      adminSessionsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
