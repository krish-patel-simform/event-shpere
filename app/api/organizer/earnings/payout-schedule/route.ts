import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseBody, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  updatePayoutScheduleBodySchema,
  updatePayoutScheduleResponseSchema,
} from "@/src/core/stripe/payout-schedule.schemas";
import { earningsService } from "@/src/features/earnings/server";

// The signed-in organizer changes how often Stripe pays their money to their bank (daily, weekly on
// one day, monthly on one day). The body is only the interval and its day: the Stripe account is
// the organizer's OPEN payout account, found from the session on the server, never from the
// request. 409 when there is no active account; 503 when Stripe does not answer (nothing changed).
// The answer is what Stripe says after the change. Personal, so no cache.
export const PUT = route(
  {
    permission: [PERMISSION.PAYOUT_ACCOUNT_MANAGE_OWN],
    rateLimit: "user-write",
  },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, updatePayoutScheduleBodySchema);
    const result = await earningsService.updatePayoutSchedule(
      currentUser,
      body,
    );
    return ok(updatePayoutScheduleResponseSchema.parse(result), {
      headers: PER_USER_HEADERS,
    });
  },
);
