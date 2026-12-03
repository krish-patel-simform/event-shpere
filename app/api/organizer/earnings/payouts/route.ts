import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  cursorPaginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  earningsPayoutsMetaSchema,
  earningsPayoutsQuerySchema,
  earningsPayoutsResponseSchema,
} from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";

// One page of the signed-in organizer's payouts, newest first, read LIVE from Stripe as their
// current connected account (the open one, else the newest closed one). The account id comes from
// our own records for this organizer, never from the request. The paging is Stripe's cursor paging
// passed straight through, one Stripe call per page: `after` (older payouts) or `before` (newer
// payouts) is a payout id from the previous answer; Stripe has no total and no page numbers. The
// status and the period are sent to Stripe. If Stripe does not answer this is a 503 (an empty list
// would be a lie). Personal, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, earningsPayoutsQuerySchema);
    const { items, meta } = await earningsPayoutsService.listPayouts(
      currentUser,
      query,
    );
    return cursorPaginated(
      earningsPayoutsResponseSchema.parse(items),
      earningsPayoutsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
