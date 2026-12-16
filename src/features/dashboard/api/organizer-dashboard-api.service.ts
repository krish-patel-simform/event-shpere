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
  attendanceSchema,
  pollParticipationSchema,
  ticketSalesSchema,
  type AnalyticsRangeRequest,
  type AttendanceDto,
  type PollParticipationDto,
  type TicketSalesDto,
} from "../schemas/organizer-analytics.schemas";
import {
  organizerKpisSchema,
  organizerRegistrationsChartSchema,
  organizerTopEventsResponseSchema,
  type OrganizerKpisDto,
  type OrganizerRegistrationsChartDto,
  type OrganizerTopEventDto,
} from "../schemas/organizer-dashboard.schemas";

/** The query string of a range. Left out when none is chosen, so the server uses its default. */
function rangeParams({ from, to }: AnalyticsRangeRequest) {
  return from && to ? { params: { from, to } } : {};
}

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

  /** Ticket sales per day for a range. No range = the server's default (the last 30 days). */
  getTicketSales(range: AnalyticsRangeRequest = {}): Promise<TicketSalesDto> {
    return apiRequest(
      {
        method: "GET",
        url: "/organizer/dashboard/ticket-sales",
        ...rangeParams(range),
      },
      ticketSalesSchema,
    );
  },

  /** Registered against checked in, per event, for a range. */
  getAttendance(range: AnalyticsRangeRequest = {}): Promise<AttendanceDto> {
    return apiRequest(
      {
        method: "GET",
        url: "/organizer/dashboard/attendance",
        ...rangeParams(range),
      },
      attendanceSchema,
    );
  },

  /** Voters per poll, for the polls that opened in a range. */
  getPollParticipation(
    range: AnalyticsRangeRequest = {},
  ): Promise<PollParticipationDto> {
    return apiRequest(
      {
        method: "GET",
        url: "/organizer/dashboard/poll-participation",
        ...rangeParams(range),
      },
      pollParticipationSchema,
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
