import { assertCronRequest, ok, route } from "@/src/core/http";
import { emailDeadLetterService } from "@/src/features/email/server";

// Removes the dead letters that are older than the retention (24 hours). Each one holds a
// one-time setup link in plaintext in Redis, and the email worker is the only other place that
// cleans them: when it is not running, nothing would. Called by Vercel Cron (always a GET,
// production only), which sends `Authorization: Bearer <CRON_SECRET>`: that header IS the
// credential, so the route is public to the session layer and checked by `assertCronRequest`
// (401 wrong, 503 when no secret is set). No rate limit: it is one scheduled caller.
//
// Safe to run twice (it only removes what is already old). The answer is only a count, never an
// id or an address.
export const GET = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    assertCronRequest(req);
    return ok(await emailDeadLetterService.cleanExpired());
  },
);
