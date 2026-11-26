import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { stripeCustomerResponseSchema } from "@/src/features/payments";
import { stripeCustomerService } from "@/src/features/payments/server";

// Makes sure the signed-in user has a Stripe Customer (created on the first call, reused after,
// so a repeat or double click is safe). The body is never read: the user is the session's. The
// Customer id is never returned.
export const POST = route(
  {
    permission: [PERMISSION.PAYMENT_CHECKOUT],
    rateLimit: "user-write",
  },
  async ({ currentUser }) => {
    await stripeCustomerService.ensureCustomer(currentUser);
    return ok(stripeCustomerResponseSchema.parse({ ready: true }), {
      headers: PER_USER_HEADERS,
    });
  },
);
