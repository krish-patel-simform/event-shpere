import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { stripeLinkResponseSchema } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// Closes the current Stripe account for good, keeps its row as history and starts a NEW account.
// Answers the new account's single-use onboarding URL, which no cache may keep. Destructive, so it
// is a POST on its own path and never reads a body.
export const POST = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const link = await payoutAccountService.replace(currentUser);
    return ok(stripeLinkResponseSchema.parse(link), {
      headers: PER_USER_HEADERS,
    });
  },
);
