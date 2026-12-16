import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { paginated, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  adminPendingOrganizersMetaSchema,
  adminPendingOrganizersResponseSchema,
} from "@/src/features/dashboard";
import { adminDashboardService } from "@/src/features/dashboard/server";

// GET /api/admin/dashboard/pending-organizers: the admin dashboard's approval queue. At most the
// 5 organizers who have waited longest, plus `meta.total` (all who wait) for "View all N".
// Approve and Reject use the organizer routes (/api/admin/organizers/[id]/verify and /reject).
// It takes no query: the size of the list is the dashboard's, not the caller's. It carries names
// and emails, so no cache may keep it. One route per dashboard block, so the page sends them
// together and each block shows as soon as its own answer is back.
export const GET = route(
  {
    auth: "signed-in",
    permission: [PERMISSION.ORGANIZER_MANAGE],
    rateLimit: "user-read",
  },
  async ({ currentUser }) => {
    const { items, meta } =
      await adminDashboardService.listPendingOrganizers(currentUser);
    return paginated(
      adminPendingOrganizersResponseSchema.parse(items),
      adminPendingOrganizersMetaSchema.parse(meta),
      { headers: PER_USER_HEADERS },
    );
  },
);
