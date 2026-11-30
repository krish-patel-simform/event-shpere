import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  created,
  ok,
  parseBody,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  createPlatformFeeBodySchema,
  createPlatformFeeResponseSchema,
  platformFeeListResponseSchema,
} from "@/src/features/payments";
import { paymentService } from "@/src/features/payments/server";

// An admin sees the fee in force and the whole history (scheduled fees too). Anyone else gets
// 401/403 from the wrapper. Admin data, so no cache may keep it.
export const GET = route(
  { permission: [PERMISSION.PLATFORM_FEE_MANAGE], rateLimit: "user-read" },
  async () => {
    const fees = await paymentService.listPlatformFees();
    return ok(platformFeeListResponseSchema.parse(fees), {
      headers: PER_USER_HEADERS,
    });
  },
);

// An admin sets a new fee (now, or from a later time). The body is only the amount and an
// optional start; the currency (USD) and the creator are set by the server.
export const POST = route(
  { permission: [PERMISSION.PLATFORM_FEE_MANAGE], rateLimit: "user-write" },
  async ({ req, currentUser }) => {
    const body = await parseBody(req, createPlatformFeeBodySchema);
    const fee = await paymentService.createPlatformFee(body, currentUser);
    return created(createPlatformFeeResponseSchema.parse(fee));
  },
);
