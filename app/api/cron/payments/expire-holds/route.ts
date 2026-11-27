import { assertCronRequest, ok, route } from "@/src/core/http";
import { paymentHoldSweepService } from "@/src/features/payments/server";

// Releases the seat holds nobody paid for: payment and held registration are cancelled, the seat
// is free, and the Stripe intent is cancelled so it cannot be paid later. A hold whose payment
// Stripe says SUCCEEDED (a webhook that was lost) is settled instead, exactly as the webhook would
// have (`settled` in the answer). Called by Vercel Cron
// (always a GET, production only), which sends `Authorization: Bearer <CRON_SECRET>`: that header
// IS the credential, so the route is public to the session layer and checked by
// `assertCronRequest` (401 wrong, 503 when no secret is set). No rate limit: it is one scheduled
// caller, and refusing it only delays the cleanup.
//
// Safe to run twice (Vercel may deliver a call twice and does not retry): a released hold is no
// longer on the list. The answer is only counts, never ids or people. Seats do not wait for this
// job: they are free the moment a hold ends, because the seat count ignores ended holds.
export const GET = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    assertCronRequest(req);
    const result = await paymentHoldSweepService.sweepExpiredHolds();
    return ok(result);
  },
);
