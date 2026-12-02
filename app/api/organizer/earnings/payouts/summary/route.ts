import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  earningsPayoutsSummaryQuerySchema,
  earningsPayoutsSummaryResponseSchema,
} from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";

// What the Earnings overview needs from the organizer's payouts, read LIVE from Stripe: the newest
// few, the failed one to warn about, and how much reached the bank in the period. Only this
// organizer's accounts are read (found from the session). Personal, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, earningsPayoutsSummaryQuerySchema);
    const summary = await earningsPayoutsService.getSummary(currentUser, query);
    return ok(earningsPayoutsSummaryResponseSchema.parse(summary), {
      headers: PER_USER_HEADERS,
    });
  },
);
