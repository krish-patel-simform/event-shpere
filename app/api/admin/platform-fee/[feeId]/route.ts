import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { noContent, parseInput, route } from "@/src/core/http";
import { getPlatformFeeParam } from "@/src/features/payments";
import { paymentService } from "@/src/features/payments/server";

// An admin cancels a fee that is scheduled for later. 404 for an unknown fee, and 409
// FEE_ALREADY_EFFECTIVE once it has started: a started fee stays as history (payments point at
// it), and the way to change it is to set a new fee.
export const DELETE = route<{ feeId: string }>(
  { permission: [PERMISSION.PLATFORM_FEE_MANAGE], rateLimit: "user-write" },
  async ({ params }) => {
    const { feeId } = parseInput(getPlatformFeeParam, await params);
    await paymentService.deletePlatformFee(feeId);
    return noContent();
  },
);
