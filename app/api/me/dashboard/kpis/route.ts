import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { attendeeKpisSchema } from "@/src/features/dashboard";
import { attendeeDashboardService } from "@/src/features/dashboard/server";

// GET /api/me/dashboard/kpis: the attendee dashboard's KPI cards in ONE request: upcoming events the
// user holds a ticket for, seats they hold in upcoming sessions, and the polls they voted in. The
// service counts them together (Promise.all). There is no id in the URL and no query: whose
// numbers these are comes from the login, so nobody can read another person's. It depends on who
// asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.REGISTRATION_VIEW_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const kpis = await attendeeDashboardService.getKpis(currentUser);
    return ok(attendeeKpisSchema.parse(kpis), { headers: PER_USER_HEADERS });
  },
);
