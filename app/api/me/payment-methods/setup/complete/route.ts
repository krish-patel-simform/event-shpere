import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, parseBody, route } from "@/src/core/http";
import {
  completeSetupBodySchema,
  completeSetupResponseSchema,
} from "@/src/features/payments";
import { paymentMethodService } from "@/src/features/payments/server";

// The follow-up after the browser confirmed the SetupIntent with Stripe. The new card is already
// saved at Stripe; this catches a card saved twice: 409 CARD_ALREADY_SAVED (the new copy was
// removed), or `renewed` (same number, later expiry: the old copy was removed). The setup id comes
// from the browser, so the service checks it belongs to the caller's own Customer (else a 404).
export const POST = route(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const { setupIntentId } = await parseBody(req, completeSetupBodySchema);
    const result = await paymentMethodService.completeAddingCard(
      currentUser,
      setupIntentId,
    );
    return ok(completeSetupResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
