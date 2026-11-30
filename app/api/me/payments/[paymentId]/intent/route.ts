import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  paymentIdParam,
  paymentIntentResponseSchema,
} from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";

// Makes (or hands back) the Stripe PaymentIntent of one payment and answers the one-time
// `clientSecret` the browser needs for Stripe's card form. There is NO body: the amount, currency
// and organizer come from our own row, so the client can never choose what it pays. 409 when it is
// already paid or processing, the hold ended, the event was cancelled or is over, or the organizer
// cannot be paid. The secret is a credential for one payment, so no cache may keep it.
export const POST = route<{ paymentId: string }>(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { paymentId } = parseInput(paymentIdParam, await params);
    const intent = await paymentCheckoutService.createOrReuseIntent(
      currentUser,
      paymentId,
    );
    return ok(paymentIntentResponseSchema.parse(intent), {
      headers: PER_USER_HEADERS,
    });
  },
);
