import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  cursorPaginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  earningsTransactionsMetaSchema,
  earningsTransactionsQuerySchema,
  earningsTransactionsResponseSchema,
} from "@/src/features/earnings";
import { earningsTransactionsService } from "@/src/features/earnings/server";

// One page of the signed-in organizer's OWN Stripe ledger (the balance transactions of their
// connected account), newest first, read LIVE from Stripe: no table of ours is involved. The
// account id comes from our own records for this organizer, never from the request. The paging is
// Stripe's cursor paging passed straight through: `after` (older lines) or `before` (newer lines)
// is a line id from the previous answer. Stripe has no total, no page numbers and no search. When
// Stripe does not answer this is a 503 (an empty list would be a lie). Personal, so never cached.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, earningsTransactionsQuerySchema);
    const { items, meta } = await earningsTransactionsService.listTransactions(
      currentUser,
      query,
    );
    return cursorPaginated(
      earningsTransactionsResponseSchema.parse(items),
      earningsTransactionsMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
