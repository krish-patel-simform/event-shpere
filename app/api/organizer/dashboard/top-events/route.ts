import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { organizerTopEventsResponseSchema } from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/top-events: "My events" on the organizer dashboard: the 5 events of
// the signed-in organizer with the most registrations (most first, any status), each with its
// seats, price, city and session count. There is no id in the URL and no query: the events are the
// login's own, and the size of the list is the dashboard's. It depends on who asks, so no cache
// may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_EVENT],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const events = await organizerDashboardService.getTopEvents(currentUser);
    return ok(organizerTopEventsResponseSchema.parse(events), {
      headers: PER_USER_HEADERS,
    });
  },
);
