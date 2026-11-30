import { ok, route } from "@/src/core/http";
import { currentPlatformFeeResponseSchema } from "@/src/features/payments";
import { paymentService } from "@/src/features/payments/server";

// Public: the platform fee in force now, which pages show to explain what a ticket costs. Only the
// amount, currency and start; the history, scheduled fees and who set them stay on the admin
// route. The same for everyone, but a change must show at once, so no cache may keep it. Null
// until the first fee is set.
export const GET = route(
  { auth: "public", rateLimit: "public-read-ip" },
  async () => {
    const fee = await paymentService.getCurrentPlatformFee();
    return ok(currentPlatformFeeResponseSchema.parse(fee), {
      headers: { "Cache-Control": "no-store" },
    });
  },
);
