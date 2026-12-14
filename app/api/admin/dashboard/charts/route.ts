import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { adminChartsSchema } from "@/src/features/dashboard";
import { adminDashboardService } from "@/src/features/dashboard/server";

// GET /api/admin/dashboard/charts: the admin dashboard's sign-ups chart and its two breakdowns in
// ONE request: new sign-ups per week for the last 8 weeks (attendees and organizer applications,
// a week with none shown as zeros), events by status, and accounts by role. The service counts
// them together (Promise.all). It is separate from the KPI route so these heavier counts never
// hold the KPI cards back. It takes no query. Platform-wide numbers: ANALYTICS_VIEW_ALL is
// checked by the wrapper (and again by the service), and no cache may keep the answer.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_ALL],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const charts = await adminDashboardService.getCharts(currentUser);
    return ok(adminChartsSchema.parse(charts), { headers: PER_USER_HEADERS });
  },
);
