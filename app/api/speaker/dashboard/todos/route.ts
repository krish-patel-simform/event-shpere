import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, PER_USER_HEADERS, route } from "@/src/core/http";
import { speakerTodosResponseSchema } from "@/src/features/dashboard";
import { speakerDashboardService } from "@/src/features/dashboard/server";

// GET /api/speaker/dashboard/todos: what the speaker still has to do, worked out from real data
// (nothing is stored): complete the profile (no bio or photo yet) and prepare a poll for each
// upcoming session that has none. Only open items are listed. Whose items these are comes from
// the login, never from the URL. It depends on who asks, so no cache may keep it.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.SPEAKER_MANAGE_OWN],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const todos = await speakerDashboardService.getTodos(currentUser);
    return ok(speakerTodosResponseSchema.parse(todos), {
      headers: PER_USER_HEADERS,
    });
  },
);
