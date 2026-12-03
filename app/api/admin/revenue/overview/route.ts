import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  revenueOverviewResponseSchema,
  revenueRangeQuerySchema,
} from "@/src/features/platform-revenue";
import { revenueService } from "@/src/features/platform-revenue/server";

// The admin's platform revenue for a range of days: the fees collected and returned, the volume,
// the fees per day, the top 3 organizers and the fee change, all from OUR payments, refunds and fee
// settings: it costs no Stripe call. Stripe's processing cost and the net are null here on purpose:
// they are Stripe's to say and come from GET /api/admin/revenue/stripe-summary.
// The range is whole days in India time, at most 12 months. The answer is for admins only and
// personal to the viewer's permission, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async ({ req }) => {
    const range = parseQuery(req, revenueRangeQuerySchema);
    const overview = await revenueService.getOverview(range);
    return ok(revenueOverviewResponseSchema.parse(overview), {
      headers: PER_USER_HEADERS,
    });
  },
);
