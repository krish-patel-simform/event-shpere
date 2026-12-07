import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  updatePayoutScheduleBodySchema,
  updatePayoutScheduleResponseSchema,
} from "@/src/core/stripe/payout-schedule.schemas";
import { revenueStripeService } from "@/src/features/platform-revenue/server";

// An admin changes how often Stripe pays the PLATFORM's own balance to the platform bank (daily,
// weekly on one day, monthly on one day). It is always EventSphere's own Stripe account (no
// `Stripe-Account` header), so the body carries only the interval and its day. 503 when Stripe does
// not answer (nothing changed). The answer is what Stripe says after the change. Admins only.
export const PUT = route(
  {
    permission: [PERMISSION.PLATFORM_PAYOUT_SCHEDULE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ req }) => {
    const body = await parseBody(req, updatePayoutScheduleBodySchema);
    const result = await revenueStripeService.updatePayoutSchedule(body);
    return ok(updatePayoutScheduleResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
