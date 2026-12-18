import { assertCronRequest, ok, route } from "@/src/core/http";
import { notificationRetentionService } from "@/src/features/notifications/server";

// Deletes the notifications that were READ and are older than 90 days, so the table does not grow
// for ever. An unread notification is never deleted. Called by Vercel Cron (always a GET,
// production only), which sends `Authorization: Bearer <CRON_SECRET>`: that header IS the
// credential, so the route is public to the session layer and checked by `assertCronRequest`
// (401 wrong, 503 when no secret is set). No rate limit: it is one scheduled caller.
//
// Safe to run twice (it only removes what is already old), and one run removes at most 20,000
// rows, so it always ends in a few seconds. The answer is only a count.
export const GET = route(
  { auth: "public", rateLimit: "none" },
  async ({ req }) => {
    assertCronRequest(req);
    return ok(await notificationRetentionService.cleanOld());
  },
);
