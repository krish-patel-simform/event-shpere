import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  paymentHistoryMetaSchema,
  paymentHistoryQuerySchema,
  paymentHistoryResponseSchema,
} from "@/src/features/payment-history";
import { paymentHistoryService } from "@/src/features/payment-history/server";

// The signed-in buyer's own payments and refunds, one page, newest first: each payment is a line
// and each refund is its own line. Read from OUR database (payments and refunds), never from
// Stripe, so a page costs no Stripe call. `meta` carries the total, the last-12-months figures and
// the payments still waiting to be paid. Only the caller's rows ever come back (their id is in
// every query), and the answer is personal, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_OWN], rateLimit: "user-read" },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, paymentHistoryQuerySchema);
    const { items, meta } = await paymentHistoryService.listMyHistory(
      currentUser,
      query,
    );
    return paginated(
      paymentHistoryResponseSchema.parse(items),
      paymentHistoryMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
