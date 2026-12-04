import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  listMySessionsQuerySchema,
  mySessionsMetaSchema,
  mySessionsResponseSchema,
} from "@/src/features/sessions";
import { mySessionService } from "@/src/features/sessions/server";

// "My sessions": every session the signed-in speaker presents, one page. The query follows the
// page's controls:
//   ?status=all|scheduled|draft|cancelled|past   (the tab; default all)
//   ?search=...        (title contains, ignoring case)
//   ?eventId=<uuid>    (one event)   ?type=talk|workshop|panel|keynote   (the format)
//   ?sort=date|registrations         (default date: soonest first)
//   ?page=1&pageSize=10              (pageSize 1 to 50)
// The meta also carries the count of each tab and the events for the Event select. There is no id
// in the URL: whose sessions these are comes from the login, so a speaker can never list another
// speaker's. SPEAKER_MANAGE_OWN is checked by the wrapper. Per person, so never cached.
export const GET = route(
  { permission: [PERMISSION.SPEAKER_MANAGE_OWN], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, listMySessionsQuerySchema);
    const { items, meta } = await mySessionService.listMySessions(
      query,
      currentUser,
    );
    return paginated(
      mySessionsResponseSchema.parse(items),
      mySessionsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
