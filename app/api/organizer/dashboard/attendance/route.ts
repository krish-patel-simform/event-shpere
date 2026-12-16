import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  analyticsRangeQuerySchema,
  attendanceSchema,
} from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/attendance: for the organizer's published events that started in
// the range (the 8 most recent that have begun, oldest first): how many people are registered and
// how many of them checked in.
//   ?from=2026-12-01&to=2026-12-14   (both IST days, both included; both or neither; at most 366
//   days; left out = the last 30 days)
// Whose events these are comes from the login, never from the URL. It depends on who asks, so no
// cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_EVENT],
    rateLimit: "user-read",
  },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, analyticsRangeQuerySchema);
    const attendance = await organizerDashboardService.getAttendance(
      query,
      currentUser,
    );
    return ok(attendanceSchema.parse(attendance), {
      headers: PER_USER_HEADERS,
    });
  },
);
