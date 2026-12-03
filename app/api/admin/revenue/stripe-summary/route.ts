import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  revenueRangeQuerySchema,
  revenueStripeSummaryResponseSchema,
} from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";

// What STRIPE says the platform earned in a range of days: the fees collected and returned, Stripe's
// processing cost and the net, added up from the platform's own Stripe ledger (no `Stripe-Account`
// header). When Stripe does not answer, or the range has more ledger lines than we read, this still
// answers 200 with `stripe: "unavailable"` or `"too_large"` and no figures (never a made-up zero),
// so the page keeps the figures from our own database. Admins only; never cached.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async ({ req }) => {
    const range = parseQuery(req, revenueRangeQuerySchema);
    const summary = await revenueStripeService.getSummary(range);
    return ok(revenueStripeSummaryResponseSchema.parse(summary), {
      headers: PER_USER_HEADERS,
    });
  },
);
