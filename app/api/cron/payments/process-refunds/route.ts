import { assertCronRequest, ok, route } from "@/src/core/http";
import { paymentRefundService } from "@/src/features/payments/server";

// Sends the refunds that are still owed: after an organizer cancels an event or session, every paid
// ticket and seat owes its buyer the money back, and the cancel only WRITES that debt (one pending
// refund row each). This job sends them to Stripe, a batch at a time, oldest first, and asks Stripe
// about the ones already sent, which confirms a refund whose webhook was lost. A refund Stripe
// refuses for good is marked failed for an admin. Called by Vercel Cron (always a GET, production
// only), which sends `Authorization: Bearer <CRON_SECRET>`: that header IS the credential, so the
// route is public to the session layer and checked by `assertCronRequest` (401 wrong, 503 when no
// secret is set). No rate limit: it is one scheduled caller, and refusing it only delays refunds.
//
// Safe to run twice: the idempotency key at Stripe is the refund row's own id, and a confirmed
// refund is no longer pending. The answer is only counts, never ids or people. On the free Vercel
// plan a cron runs at most once a day, so locally (and when in a hurry) call it by hand.
export const GET = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    assertCronRequest(req);
    const result = await paymentRefundService.processPending();
    return ok(result);
  },
);
