import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  analyticsRangeQuerySchema,
  pollParticipationSchema,
} from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/poll-participation: how many people voted in each poll of the
// organizer's events that opened in the range (the 5 polls with the most voters, and one "Other
// polls" slice for the rest).
//   ?from=2026-12-01&to=2026-12-14   (both IST days, both included; both or neither; at most 366
//   days; left out = the last 30 days)
// Whose polls these are comes from the login, never from the URL. It depends on who asks, so no
// cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ANALYTICS_VIEW_EVENT],
    rateLimit: "user-read",
  },
  async ({ req, currentUser }) => {
    const query = parseQuery(req, analyticsRangeQuerySchema);
    const participation = await organizerDashboardService.getPollParticipation(
      query,
      currentUser,
    );
    return ok(pollParticipationSchema.parse(participation), {
      headers: PER_USER_HEADERS,
    });
  },
);
