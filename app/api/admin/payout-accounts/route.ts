import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { payoutAccountListResponseSchema } from "@/src/features/payments";
import { payoutAccountService } from "@/src/features/payments/server";

// An admin sees every verified organizer's payout account, read-only. Account ids are masked
// by the service. Admin data, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PAYMENT_VIEW_ALL], rateLimit: "user-read" },
  async () => {
    const accounts = await payoutAccountService.listForAdmin();
    return ok(payoutAccountListResponseSchema.parse(accounts), {
      headers: PER_USER_HEADERS,
    });
  },
);
