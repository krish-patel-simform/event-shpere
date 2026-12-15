import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseInput, route } from "@/src/core/http";
import {
  emailDeadLetterParamSchema,
  retryEmailDeadLetterResponseSchema,
} from "@/src/features/email";
import { emailDeadLetterService } from "@/src/features/email/server";

// A manual retry: the email goes back into the email queue with a single attempt. If it fails
// again it returns to the dead letter queue and can be retried again. No body. 404 if it is not
// in the dead letter queue. The answer says it was queued, not that it was sent.
export const POST = route<{ jobId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.EMAIL_FAILURE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ params }) => {
    const { jobId } = parseInput(emailDeadLetterParamSchema, await params);
    const result = await emailDeadLetterService.retry(jobId);
    return ok(retryEmailDeadLetterResponseSchema.parse(result));
  },
);
