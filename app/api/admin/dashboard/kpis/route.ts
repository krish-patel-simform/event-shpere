import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  adminKpisQuerySchema,
  adminKpisSchema,
} from "@/src/features/dashboard";
import { adminDashboardService } from "@/src/features/dashboard/server";

// GET /api/admin/dashboard/kpis: every KPI card of the admin dashboard in ONE request (total and
// new users, approved and waiting organizers, published and draft events, registrations with the
// change against the period before, suspended users). The service counts them together
// (Promise.all), so the browser pays one round trip, not one per card.
//   ?periodDays=7|30|90   (default 30: what "new users" and "registrations" cover)
// Platform-wide numbers: ANALYTICS_VIEW_ALL is checked by the wrapper (and again by the service),
// and no cache may keep the answer.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_ALL],
    rateLimit: "user-read",
  },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, adminKpisQuerySchema);
    const kpis = await adminDashboardService.getKpis(query, currentUser);
    return ok(adminKpisSchema.parse(kpis), { headers: PER_USER_HEADERS });
  },
);
