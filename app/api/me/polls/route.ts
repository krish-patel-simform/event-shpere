import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  listMyPollsQuerySchema,
  myPollsMetaSchema,
  myPollsResponseSchema,
} from "@/src/features/polls";
import { pollService } from "@/src/features/polls/server";

// The attendee's live polls: the polls of the sessions they booked a seat in, grouped
// event → sessions → polls and paged by event.
//   ?status=open|closed        (default open: live now)
//   ?order=newest|oldest       (by when the poll was opened; default newest first)
//   ?page=1&pageSize=5         (pageSize counts events, 1 to 20)
// POLL_VIEW is checked by the wrapper; the reach (a standing session seat) is part of the query,
// so someone with no seat just gets an empty page. Per person, so never cached.
export const GET = route(
  { permission: [PERMISSION.POLL_VIEW], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, listMyPollsQuerySchema);
    const { items, meta } = await pollService.listMyPolls(query, currentUser);
    return paginated(
      myPollsResponseSchema.parse(items),
      myPollsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
