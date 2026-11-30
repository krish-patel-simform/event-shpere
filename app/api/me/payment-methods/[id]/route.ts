import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { paymentMethodIdParam } from "@/src/features/payments";
import { paymentMethodService } from "@/src/features/payments/server";

// Removes one of the user's own saved cards. A card that does not exist or belongs to someone
// else is the same 404, so ids cannot be probed.
export const DELETE = route<{ id: string }>(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { id } = parseInput(paymentMethodIdParam, await params);
    await paymentMethodService.removeCard(currentUser, id);
    return noContent();
  },
);
