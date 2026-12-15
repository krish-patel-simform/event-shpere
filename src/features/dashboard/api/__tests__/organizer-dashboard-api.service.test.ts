import { apiRequest } from "../../../../core/api-client/base-api.service";
import { publishReadinessResponseSchema } from "../../../events";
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
});
