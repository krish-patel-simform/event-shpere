import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  created,
  paginated,
  parseBody,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  createPlatformFeeBodySchema,
  createPlatformFeeResponseSchema,
  platformFeeListMetaSchema,
  platformFeeListQuerySchema,
  platformFeeListResponseSchema,
} from "@/src/features/payments";
import { paymentService } from "@/src/features/payments/server";

// An admin sees one page of the fee history, newest first (scheduled fees too): `?page&pageSize`.
// The meta also carries the fee in force and the next scheduled change, so the page's summary does
// not need the whole history. Anyone else gets 401/403 from the wrapper. Admin data, so no cache
// may keep it.
export const GET = route(
  { permission: [PERMISSION.PLATFORM_FEE_MANAGE], rateLimit: "user-read" },
  async ({ req }) => {
    const query = parseQuery(req, platformFeeListQuerySchema);
    const { items, meta } = await paymentService.listPlatformFees(query);
    return paginated(
      platformFeeListResponseSchema.parse(items),
      platformFeeListMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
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
