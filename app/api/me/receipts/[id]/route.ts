import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  receiptIdParam,
  receiptResponseSchema,
} from "@/src/features/payment-history";
import { paymentHistoryService } from "@/src/features/payment-history/server";

// One receipt of the signed-in buyer. The id is a payment's or a refund's own id (the receipt
// number). Someone else's id, an unknown id, a payment that never succeeded and a refund still on
// its way are all the same 404. The card comes from Stripe when the receipt is opened; if Stripe
// cannot be asked the receipt is still returned, with `card: null`.
export const GET = route<{ id: string }>(
  { permission: [PERMISSION.PAYMENT_VIEW_OWN], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { id } = parseInput(receiptIdParam, await params);
    const receipt = await paymentHistoryService.getMyReceipt(currentUser, id);
    return ok(receiptResponseSchema.parse(receipt), {
      headers: PER_USER_HEADERS,
    });
  },
);
