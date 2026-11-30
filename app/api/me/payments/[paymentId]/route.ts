import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  paymentIdParam,
  paymentStatusResponseSchema,
} from "@/src/features/payments";
import { paymentCheckoutService } from "@/src/features/payments/server";

// The signed-in buyer's own payment, read from OUR database: amounts, until when the seat is
// held, the event, and where the payment stands. The checkout page reads it, and the return page
// polls it until the webhook has confirmed the payment. Never from the browser's redirect. Someone
// else's payment and an unknown id are the same 404.
export const GET = route<{ paymentId: string }>(
  { permission: [PERMISSION.PAYMENT_CHECKOUT], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { paymentId } = parseInput(paymentIdParam, await params);
    const payment = await paymentCheckoutService.getMyPayment(
      currentUser,
      paymentId,
    );
    return ok(paymentStatusResponseSchema.parse(payment), {
      headers: PER_USER_HEADERS,
    });
  },
);
