import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { savedCardListResponseSchema } from "@/src/features/payments";
import { paymentMethodService } from "@/src/features/payments/server";

// The signed-in user's saved cards (brand, last 4, expiry), newest first. Empty for a user who
// never saved one. The user is the session's: no id is read from the request.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-read" },
  async ({ currentUser }) => {
    const cards = await paymentMethodService.listCards(currentUser);
    return ok(savedCardListResponseSchema.parse(cards), {
      headers: PER_USER_HEADERS,
    });
  },
);
