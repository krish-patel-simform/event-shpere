import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  earningsPayoutDetailResponseSchema,
  payoutIdParam,
} from "@/src/features/earnings";
import { earningsPayoutsService } from "@/src/features/earnings/server";

// One payout of the signed-in organizer, read LIVE from Stripe. The id in the address is only a
// question: the server asks Stripe for it AS each of the organizer's own accounts, and Stripe
// answers "no such payout" for another account's payout. So someone else's payout and an unknown
// id are the same 404. Personal, so no cache may keep it.
export const GET = route<{ payoutId: string }>(
  { permission: [PERMISSION.PAYMENT_VIEW_EVENT], rateLimit: "user-read" },
  async ({ params, currentUser }) => {
    const { payoutId } = parseInput(payoutIdParam, await params);
    const detail = await earningsPayoutsService.getPayout(
      currentUser,
      payoutId,
    );
    return ok(earningsPayoutDetailResponseSchema.parse(detail), {
      headers: PER_USER_HEADERS,
    });
  },
);
