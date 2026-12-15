// Calls to the organizer dashboard API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. One call per dashboard block: the page sends
// them together, so each block shows as soon as its own answer arrives. None takes an id: whose
// numbers these are comes from the login.
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  publishReadinessResponseSchema,
  type PublishReadinessDto,
} from "../../events";
import {
  organizerKpisSchema,
  organizerRegistrationsChartSchema,
  organizerTopEventsResponseSchema,
  type OrganizerKpisDto,
  type OrganizerRegistrationsChartDto,
  type OrganizerTopEventDto,
} from "../schemas/organizer-dashboard.schemas";

export const organizerDashboardApiService = {
  /** Every KPI card in one request. */
  getKpis(): Promise<OrganizerKpisDto> {
    return apiRequest(
      { method: "GET", url: "/organizer/dashboard/kpis" },
      organizerKpisSchema,
    );
  },

  /** Registrations per day for the last 14 days, and the change against the 14 days before. */
  getRegistrationsChart(): Promise<OrganizerRegistrationsChartDto> {
    return apiRequest(
      { method: "GET", url: "/organizer/dashboard/registrations-chart" },
      organizerRegistrationsChartSchema,
    );
  },

  /**
   * "Ready to publish?": the checklist of the organizer's draft closest to launch, and whether it
   * can be published. null = no draft is waiting.
   */
  getPublishReadiness(): Promise<PublishReadinessDto | null> {
    return apiRequest(
      { method: "GET", url: "/organizer/dashboard/publish-readiness" },
      publishReadinessResponseSchema,
    );
  },

  /** "My events": the 5 events with the most registrations. */
  getTopEvents(): Promise<OrganizerTopEventDto[]> {
    return apiRequest(
      { method: "GET", url: "/organizer/dashboard/top-events" },
      organizerTopEventsResponseSchema,
    );
  },
};
