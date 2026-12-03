import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  cursorPaginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  revenueTransactionsMetaSchema,
  revenueTransactionsQuerySchema,
  revenueTransactionsResponseSchema,
} from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";

// One page of the PLATFORM's own Stripe ledger (its balance transactions), newest first, read LIVE
// from Stripe: no table of ours is involved. The paging is Stripe's cursor paging passed straight
// through: `after` (older lines) or `before` (newer lines) is a line id from the previous answer.
// Stripe has no total, no page numbers and no search. When Stripe does not answer this is a 503
// (an empty list would be a lie). Admins only; never cached.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async ({ req }) => {
    const query = parseQuery(req, revenueTransactionsQuerySchema);
    const { items, meta } = await revenueStripeService.listTransactions(query);
    return cursorPaginated(
      revenueTransactionsResponseSchema.parse(items),
      revenueTransactionsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
