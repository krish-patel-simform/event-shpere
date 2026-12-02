import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { earningsBalanceResponseSchema } from "@/src/features/earnings";
import { earningsService } from "@/src/features/earnings/server";

// Where the signed-in organizer's money is (available, pending, in transit), read LIVE from Stripe
// as their connected account(s). The account ids come from our own records for this organizer,
// never from the request, so nobody can read another organizer's balance. When Stripe does not
// answer this still answers 200 with `stripe: "unavailable"` and no figures (never a made-up
// zero), so the page can keep showing the sales that come from our database. Personal, so no cache.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ currentUser }) => {
    const balance = await earningsService.getBalance(currentUser);
    return ok(earningsBalanceResponseSchema.parse(balance), {
      headers: PER_USER_HEADERS,
    });
  },
);
