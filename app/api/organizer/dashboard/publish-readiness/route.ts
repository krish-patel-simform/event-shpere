import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { publishReadinessResponseSchema } from "@/src/features/events";
import { eventService } from "@/src/features/events/server";

// GET /api/organizer/dashboard/publish-readiness: "Ready to publish?" on the organizer dashboard:
// the checklist of the signed-in organizer's draft that is closest to launch (soonest start, not
// over yet), and whether it can be published. It is the SAME checklist the Publish action
// enforces, so "ready" here means Publish will not refuse it for these reasons. `data` is null
// when no draft is waiting. If the CMS is down the content item says it could not be checked (the
// event is then not ready) and the answer is still 200. There is no id in the URL and no query:
// the event is the login's own, and the service checks the organizer is still approved. It
// depends on who asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.EVENT_MANAGE_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const readiness = await eventService.getNextDraftReadiness(currentUser);
    return ok(publishReadinessResponseSchema.parse(readiness), {
      headers: PER_USER_HEADERS,
    });
  },
);
