// Calls to the admin dashboard API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. One call per dashboard block: the page sends
// them together, so each block shows as soon as its own answer arrives.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  adminChartsSchema,
  adminKpisSchema,
  adminPendingOrganizersMetaSchema,
  adminPendingOrganizersResponseSchema,
  adminUpcomingEventsResponseSchema,
  type AdminChartsDto,
  type AdminKpisDto,
  type AdminKpisRequest,
  type UpcomingEventDto,
} from "../schemas/admin-dashboard.schemas";

export const adminDashboardApiService = {
  /** Every KPI card in one request. `periodDays` left out = the server's default (30). */
  getKpis({ periodDays }: AdminKpisRequest = {}): Promise<AdminKpisDto> {
    return apiRequest(
      {
        method: "GET",
        url: "/admin/dashboard/kpis",
        // Left out when not set, so the server uses its own default.
        ...(periodDays ? { params: { periodDays } } : {}),
      },
      adminKpisSchema,
    );
  },

  /** The sign-ups chart, events by status and accounts by role in one request. */
  getCharts(): Promise<AdminChartsDto> {
    return apiRequest(
      { method: "GET", url: "/admin/dashboard/charts" },
      adminChartsSchema,
    );
  },

  /** The organizers waiting longest (at most 5) and how many wait in all (`meta.total`). */
  getPendingOrganizers() {
    return apiRequestPage(
      { method: "GET", url: "/admin/dashboard/pending-organizers" },
      adminPendingOrganizersResponseSchema,
      adminPendingOrganizersMetaSchema,
    );
  },

  /** The next 5 events by start date that are not cancelled and not over. */
  getUpcomingEvents(): Promise<UpcomingEventDto[]> {
    return apiRequest(
      { method: "GET", url: "/admin/dashboard/upcoming-events" },
      adminUpcomingEventsResponseSchema,
    );
  },
};
