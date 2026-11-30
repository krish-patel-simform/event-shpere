import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  paymentIdParam,
  paymentStatusResponseSchema,
} from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";

// "Ask Stripe": the buyer's page calls this when the webhook is late or lost. If the payment is
// still undecided here, the server reads its PaymentIntent from Stripe and, ONLY if Stripe says it
// succeeded, applies it exactly as the webhook would (the ticket, or a refund when there is no
// seat or it is a duplicate). No body: the payment comes from the URL and its ownership from the
// session, and nothing the browser says counts as proof of money. Safe to repeat and to race with
// the webhook. 404 for a payment that is not the caller's; 503 when Stripe or the database is down.
export const POST = route<{ paymentId: string }>(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { paymentId } = parseInput(paymentIdParam, await params);
    const payment = await paymentCheckoutService.syncMyPayment(
      currentUser,
      paymentId,
    );
    return ok(paymentStatusResponseSchema.parse(payment), {
      headers: PER_USER_HEADERS,
    });
  },
);
