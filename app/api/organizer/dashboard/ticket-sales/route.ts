import { PERMISSION } from "@/src/core/auth/permission-catalog";
import { ok, parseQuery, PER_USER_HEADERS, route } from "@/src/core/http";
import {
  analyticsRangeQuerySchema,
  ticketSalesSchema,
} from "@/src/features/dashboard";
import { organizerDashboardService } from "@/src/features/dashboard/server";

// GET /api/organizer/dashboard/ticket-sales: the money paid for the organizer's event tickets per
// IST day and how many tickets (gross: a refund later does not take a sale off its day; the
// platform fee is left out), with a zero for a day without a sale.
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
    const sales = await organizerDashboardService.getTicketSales(
      query,
      currentUser,
    );
    return ok(ticketSalesSchema.parse(sales), { headers: PER_USER_HEADERS });
  },
);
