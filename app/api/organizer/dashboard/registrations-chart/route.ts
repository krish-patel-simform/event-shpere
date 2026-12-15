import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { organizerRegistrationsChartSchema } from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/registrations-chart: registrations per day across the organizer's
// events for the last 14 days (oldest first, a day with none as zero), and the change against the
// 14 days before (null when there is nothing to compare with). Whose events these are comes from
// the login, never from the URL. It depends on who asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_EVENT],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const chart =
      await organizerDashboardService.getRegistrationsChart(currentUser);
    return ok(organizerRegistrationsChartSchema.parse(chart), {
      headers: PER_USER_HEADERS,
    });
  },
);
