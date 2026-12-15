import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { organizerKpisSchema } from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/kpis: the organizer dashboard's KPI cards in ONE request: published,
// draft and completed events, registrations (and this week's), and the share of seats taken. The
// service counts them together (Promise.all). There is no id in the URL and no query: whose
// numbers these are comes from the login, so an organizer can never read another's. The service
// also checks the organizer is still approved. It depends on who asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_EVENT],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const kpis = await organizerDashboardService.getKpis(currentUser);
    return ok(organizerKpisSchema.parse(kpis), { headers: PER_USER_HEADERS });
  },
);
