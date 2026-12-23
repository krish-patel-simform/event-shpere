import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  earningsEventsMetaSchema,
  earningsEventsQuerySchema,
  earningsEventsResponseSchema,
} from "@/src/features/earnings";
import { earningsService } from "@/src/features/earnings/server";

// One page of the signed-in organizer's "Earnings by event" for a period, searched by event title,
// from OUR database (payments and refunds): it costs no Stripe call. `meta.total` counts every
// matching event and `meta.totals` is the Total row over all of them, not just this page. The
// organizer is found from the session, never from the request, so one organizer can never read
// another's money. The answer is personal, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, earningsEventsQuerySchema);
    const { items, meta } = await earningsService.listEventEarnings(
      currentUser,
      query,
    );
    return paginated(
      earningsEventsResponseSchema.parse(items),
      earningsEventsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
