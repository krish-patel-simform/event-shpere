import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  listPollOverviewQuerySchema,
  pollOverviewMetaSchema,
  pollOverviewResponseSchema,
} from "@/src/features/polls";
import { pollOverviewService } from "@/src/features/polls/server";

// GET /api/polls/overview: the polls overview of someone who MANAGES polls, one page of events with
// their sessions and the poll figures of each. ONE route for the organizer, the admin and the
// speaker: which sessions it lists comes from the caller's permission, never from the URL
// (POLL_MANAGE_ALL every session, POLL_MANAGE_EVENT the sessions of their own events,
// POLL_MANAGE_ASSIGNED the sessions they present). Read-only: polls are changed on the session's
// own Polls tab.
//   ?status=all|live|upcoming|closed  (the tab; default all. live/upcoming are by the session's
//                                      time, closed = a session with at least one closed poll)
//   ?eventId=<uuid>   ?organizerId=<uuid>   (organizerId is read for an admin only)
//   ?withPolls=true                   (leave out the sessions that have no poll)
//   ?page=1&pageSize=5                (pageSize counts events, 1 to 20)
// The meta also carries the count of each tab, the figures of the cards and the events for the
// Event select. The route only needs a login: the service checks the three permissions (the
// wrapper's `permission` option demands ALL of the ones it lists, and no role holds all three).
// The answer depends on who asks, so no cache may keep it.
export const GET = route(
  { auth: "signed-in", rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, listPollOverviewQuerySchema);
    const { items, meta } = await pollOverviewService.listOverview(
      query,
      currentUser,
    );
    return paginated(
      pollOverviewResponseSchema.parse(items),
      pollOverviewMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
