import { PERMISSION } from "@/src/core/auth/permission-catalog";
import {
  noContent,
  ok,
  parseInput,
  PER_USER_HEADERS,
  route,
} from "@/src/core/http";
import {
  emailDeadLetterDetailSchema,
  emailDeadLetterParamSchema,
} from "@/src/features/email";
import { emailDeadLetterService } from "@/src/features/email/server";

// One dead letter: what failed, why, how often, whether the one manual retry is still free, and
// when the link inside the email stops working. 404 if it is not (or no longer) in the queue.
export const GET = route<{ jobId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.EMAIL_FAILURE_MANAGE],
    rateLimit: "user-read",
  },
  async ({ params }) => {
    const { jobId } = parseInput(emailDeadLetterParamSchema, await params);
    const detail = await emailDeadLetterService.get(jobId);
    return ok(emailDeadLetterDetailSchema.parse(detail), {
      headers: PER_USER_HEADERS,
    });
  },
);

// The admin gives up on this email and removes it from the queue (204). 404 if it is not there.
export const DELETE = route<{ jobId: string }>(
  {
    auth: "signed-in",
    permission: [PERMISSION.EMAIL_FAILURE_MANAGE],
    rateLimit: "user-write",
  },
  async ({ params }) => {
    const { jobId } = parseInput(emailDeadLetterParamSchema, await params);
    await emailDeadLetterService.discard(jobId);
    return noContent();
  },
);
