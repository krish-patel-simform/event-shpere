import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { adminUpcomingEventsResponseSchema } from "@/src/features/dashboard";
import { adminDashboardService } from "@/src/features/dashboard/server";

// GET /api/admin/dashboard/upcoming-events: the admin dashboard's "Upcoming events". The next 5
// LIVE or UPCOMING events, whoever organizes them, each with its venue, organizer and
// registered / capacity. The events are filtered first, then sorted by start date: a cancelled
// event and an event that is over (completed) never come back, however recent their start date;
// an event that is on right now (started, not over) does. Drafts are listed too (they are
// upcoming, not live). It takes no query: the size of the list is the dashboard's. It lists
// every organizer's events, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.EVENT_MANAGE_ALL],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const events = await adminDashboardService.listUpcomingEvents(currentUser);
    return ok(adminUpcomingEventsResponseSchema.parse(events), {
      headers: PER_USER_HEADERS,
    });
  },
);
