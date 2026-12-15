import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  paginated,
  parseQuery,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  getEmailDeadLettersQuerySchema,
  getEmailDeadLettersResponseSchema,
} from "@/src/features/email";
import { emailDeadLetterService } from "@/src/features/email/server";

// The emails that failed all their attempts (the dead letter queue), newest first. Admin only
// (EMAIL_FAILURE_MANAGE). The rows show a masked address and the failure, never the job data
// (it holds one-time links). Admin-specific, so no cache may keep the answer.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.EMAIL_FAILURE_MANAGE],
    rateLimit: "user-read",
  },
  async ({ req }) => {
    const query = parseQuery(req, getEmailDeadLettersQuerySchema);
    const { items, meta } = await emailDeadLetterService.list(query);
    return paginated(getEmailDeadLettersResponseSchema.parse(items), meta, {
      headers: PER_USER_HEADERS,
    });
  },
);
