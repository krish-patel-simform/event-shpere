import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { myPayoutAccountResponseSchema } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// Connects a disconnected account again: the same Stripe account, no new onboarding. Answers the
// account as Stripe reports it now (the organizer may still have something to finish).
export const POST = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const account = await payoutAccountService.reconnect(currentUser);
    return ok(myPayoutAccountResponseSchema.parse(account), {
      headers: PER_USER_HEADERS,
    });
  },
);
