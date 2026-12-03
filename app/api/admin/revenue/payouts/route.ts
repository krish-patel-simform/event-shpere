import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  cursorPaginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  revenuePayoutsMetaSchema,
  revenuePayoutsQuerySchema,
  revenuePayoutsResponseSchema,
} from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";

// One page of the transfers from EventSphere's Stripe balance to the platform bank, newest first,
// read LIVE from Stripe. The paging is Stripe's cursor paging passed straight through: `after`
// (older payouts) or `before` (newer payouts) is a payout id from the previous answer. The status
// and the date range are applied by Stripe. Stripe has no total and no page numbers. If Stripe does
// not answer this is a 503 (an empty list would be a lie). Admins only; never cached.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async ({ req }) => {
    const query = parseQuery(req, revenuePayoutsQuerySchema);
    const { items, meta } = await revenueStripeService.listPayouts(query);
    return cursorPaginated(
      revenuePayoutsResponseSchema.parse(items),
      revenuePayoutsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
