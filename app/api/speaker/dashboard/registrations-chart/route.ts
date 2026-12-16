import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { speakerRegistrationsChartSchema } from "@/src/features/dashboard";
import { speakerDashboardService } from "@/src/features/dashboard/server";

// GET /api/speaker/dashboard/registrations-chart: the running total of bookings across the
// speaker's sessions for the last 14 days (oldest first; a day with none repeats the day before).
// Whose sessions these are comes from the login, never from the URL. It depends on who asks, so no
// cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.SPEAKER_MANAGE_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const chart =
      await speakerDashboardService.getRegistrationsChart(currentUser);
    return ok(speakerRegistrationsChartSchema.parse(chart), {
      headers: PER_USER_HEADERS,
    });
  },
);
