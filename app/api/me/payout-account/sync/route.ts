import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { myPayoutAccountResponseSchema } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// Re-reads the organizer's account on Stripe and saves what it says (the page Stripe sends them
// back to calls this). A POST because it writes and calls Stripe: it must never be cached or
// prefetched. Null = the organizer has not started.
export const POST = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const account = await payoutAccountService.syncMyAccount(currentUser);
    return ok(myPayoutAccountResponseSchema.parse(account), {
      headers: PER_USER_HEADERS,
    });
  },
);
