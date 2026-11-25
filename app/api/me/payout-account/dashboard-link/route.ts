import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { stripeLinkResponseSchema } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// A short-lived URL to the organizer's own Stripe dashboard. 409 until their onboarding details
// are in. The URL is a secret for a few minutes: no cache may keep it.
export const POST = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const link = await payoutAccountService.openDashboard(currentUser);
    return ok(stripeLinkResponseSchema.parse(link), {
      headers: PER_USER_HEADERS,
    });
  },
);
