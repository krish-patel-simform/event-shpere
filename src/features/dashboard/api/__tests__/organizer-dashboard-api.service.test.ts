import { apiRequest } from "../../../../core/api-client/base-api.service";
import { publishReadinessResponseSchema } from "../../../events";
import {
  attendanceSchema,
  pollParticipationSchema,
  ticketSalesSchema,
} from "../../schemas/organizer-analytics.schemas";
import {
  organizerKpisSchema,
  organizerRegistrationsChartSchema,
  organizerTopEventsResponseSchema,
} from "../../schemas/organizer-dashboard.schemas";
import { organizerDashboardApiService } from "../organizer-dashboard-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("organizerDashboardApiService", () => {
  it("getKpis reads the KPI route once for every card, parsed with the KPI schema, and sends no id", () => {
    organizerDashboardApiService.getKpis();

    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/organizer/dashboard/kpis" },
      organizerKpisSchema,
    );
  });

  it("getRegistrationsChart reads the chart route, parsed with the chart schema", () => {
    organizerDashboardApiService.getRegistrationsChart();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/organizer/dashboard/registrations-chart" },
      organizerRegistrationsChartSchema,
    );
  });

  it("getPublishReadiness reads the readiness route, parsed with the nullable readiness schema", () => {
    organizerDashboardApiService.getPublishReadiness();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/organizer/dashboard/publish-readiness" },
      publishReadinessResponseSchema,
    );
  });

  it("getTopEvents reads the top events route, parsed with the list schema", () => {
    organizerDashboardApiService.getTopEvents();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/organizer/dashboard/top-events" },
      organizerTopEventsResponseSchema,
    );
  });

  describe.each([
    [
      "getTicketSales",
      "/organizer/dashboard/ticket-sales",
      ticketSalesSchema,
    ] as const,
    [
      "getAttendance",
      "/organizer/dashboard/attendance",
      attendanceSchema,
    ] as const,
    [
      "getPollParticipation",
      "/organizer/dashboard/poll-participation",
      pollParticipationSchema,
    ] as const,
  ])("%s", (method, url, schema) => {
    it("sends no query when no range is chosen, so the server's default applies", () => {
      organizerDashboardApiService[method]();

      expect(apiRequest).toHaveBeenCalledWith({ method: "GET", url }, schema);
    });

    it("sends both ends of a chosen range as the query, parsed with its own schema", () => {
      organizerDashboardApiService[method]({
        from: "2026-12-01",
        to: "2026-12-14",
      });

      expect(apiRequest).toHaveBeenCalledWith(
        {
          method: "GET",
          url,
          params: { from: "2026-12-01", to: "2026-12-14" },
        },
        schema,
      );
    });

    it("never sends half a range", () => {
      organizerDashboardApiService[method]({ from: "2026-12-01" });

      expect(apiRequest).toHaveBeenCalledWith({ method: "GET", url }, schema);
    });
  });
});
