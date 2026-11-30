import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { setupIntentResponseSchema } from "@/src/features/payments";
import { paymentMethodService } from "@/src/features/payments/server";

// Starts adding a card: answers the one-time `clientSecret` the browser needs to show Stripe's
// card form. 409 CARD_LIMIT_REACHED at the limit. The body is never read. The secret is a
// credential for one setup, so no cache may keep it.
export const POST = route(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ currentUser }) => {
    const setup = await paymentMethodService.startAddingCard(currentUser);
    return ok(setupIntentResponseSchema.parse(setup), {
      headers: PER_USER_HEADERS,
    });
  },
);
