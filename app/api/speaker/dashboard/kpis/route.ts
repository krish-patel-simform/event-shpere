import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { speakerKpisSchema } from "@/src/features/dashboard";
import { speakerDashboardService } from "@/src/features/dashboard/server";

// GET /api/speaker/dashboard/kpis: the speaker dashboard's KPI cards in ONE request: upcoming and
// not-yet-scheduled sessions, and the bookings across the speaker's sessions (and this week's).
// The service counts them together (Promise.all). There is no id in the URL and no query: whose
// numbers these are comes from the login, so a speaker can never read another's. It depends on
// who asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.SPEAKER_MANAGE_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const kpis = await speakerDashboardService.getKpis(currentUser);
    return ok(speakerKpisSchema.parse(kpis), { headers: PER_USER_HEADERS });
  },
);
