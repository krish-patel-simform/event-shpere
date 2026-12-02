import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  earningsOverviewQuerySchema,
  earningsOverviewResponseSchema,
} from "@/src/features/earnings";
import { earningsService } from "@/src/features/earnings/server";

// The signed-in organizer's own sales, refunds, earnings per day and per event for a period, read
// from OUR database (payments and refunds): it costs no Stripe call. The organizer is found from
// the session, never from the request, so one organizer can never read another's money. The
// answer is personal, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, earningsOverviewQuerySchema);
    const overview = await earningsService.getOverview(currentUser, query);
    return ok(earningsOverviewResponseSchema.parse(overview), {
      headers: PER_USER_HEADERS,
    });
  },
);
