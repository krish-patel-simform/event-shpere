import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  paymentIdParam,
  paymentStatusResponseSchema,
} from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";

// The buyer lets go of a seat they are paying for: the PaymentIntent is cancelled on Stripe, then
// the payment and the held registration end together and the seat is free again. No body.
// Cancelling twice answers the cancelled payment again; a payment that went through, or is being
// processed, is 409 (that is a refund, not a cancel).
export const POST = route<{ paymentId: string }>(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-write" },
  async ({ params, currentUser }) => {
    const { paymentId } = parseInput(paymentIdParam, await params);
    const payment = await paymentCheckoutService.cancelMyPayment(
      currentUser,
      paymentId,
    );
    return ok(paymentStatusResponseSchema.parse(payment), {
      headers: PER_USER_HEADERS,
    });
  },
);
