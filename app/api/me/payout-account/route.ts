import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  myPayoutAccountResponseSchema,
  stripeLinkResponseSchema,
} from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// The organizer's own Stripe payout account, or null when they have not started. The organizer
// is the signed-in user: no id is read from the request.
export const GET = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const account = await payoutAccountService.getMyAccount(currentUser);
    return ok(myPayoutAccountResponseSchema.parse(account), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Starts (or resumes) onboarding and returns Stripe's single-use page URL. The body is never
// read: nothing the client sends can choose whose account this is. The URL is a short-lived
// secret, so no cache may keep it.
export const POST = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const link = await payoutAccountService.startOnboarding(currentUser);
    return ok(stripeLinkResponseSchema.parse(link), {
      headers: PER_USER_HEADERS,
    });
  },
);

// Pauses the account (the Stripe account itself is untouched and can be connected again). Answers
// the account as it is now. Like POST, nothing is read from the request.
export const DELETE = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    const account = await payoutAccountService.disconnect(currentUser);
    return ok(myPayoutAccountResponseSchema.parse(account), {
      headers: PER_USER_HEADERS,
    });
  },
);
