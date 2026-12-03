import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { revenueBalanceResponseSchema } from "@/src/features/platform-revenue";
import { revenueStripeService } from "@/src/features/platform-revenue/server";

// Where the PLATFORM's own Stripe money is (available, pending, on its way to the bank), read LIVE
// from Stripe's balance and payouts of EventSphere's account (no `Stripe-Account` header). When
// Stripe does not answer this still answers 200 with `stripe: "unavailable"` and no figures (never
// a made-up zero), so the page keeps the fees from our own database. Admins only; never cached.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async () => {
    const balance = await revenueStripeService.getBalance();
    return ok(revenueBalanceResponseSchema.parse(balance), {
      headers: PER_USER_HEADERS,
    });
  },
);
