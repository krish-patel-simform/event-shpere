import {
  apiRequest,
  apiRequestPage,
} from "../../../../core/api-client/base-api.service";
import {
  adminChartsSchema,
  adminKpisSchema,
  adminPendingOrganizersMetaSchema,
  adminPendingOrganizersResponseSchema,
  adminUpcomingEventsResponseSchema,
} from "../../schemas/admin-dashboard.schemas";
import { adminDashboardApiService } from "../admin-dashboard-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("adminDashboardApiService.getKpis", () => {
  it("reads the KPI route once for every card, parsed with the KPI schema", () => {
    adminDashboardApiService.getKpis();

    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/dashboard/kpis" },
      adminKpisSchema,
    );
  });

  it("sends the period when one is chosen", () => {
    adminDashboardApiService.getKpis({ periodDays: 7 });

    expect(apiRequest).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/admin/dashboard/kpis",
        params: { periodDays: 7 },
      },
      adminKpisSchema,
    );
  });
});

describe("adminDashboardApiService.getCharts", () => {
  it("reads the charts route once for the chart and both breakdowns, parsed with the charts schema", () => {
    adminDashboardApiService.getCharts();

    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/dashboard/charts" },
      adminChartsSchema,
    );
  });
});

describe("adminDashboardApiService.getPendingOrganizers", () => {
  it("reads the queue route, parsing the rows and the meta with the dashboard's schemas", () => {
    adminDashboardApiService.getPendingOrganizers();

    expect(apiRequestPage).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/dashboard/pending-organizers" },
      adminPendingOrganizersResponseSchema,
      adminPendingOrganizersMetaSchema,
    );
  });
});

describe("adminDashboardApiService.getUpcomingEvents", () => {
  it("reads the upcoming events route, parsed with the dashboard's schema", () => {
    adminDashboardApiService.getUpcomingEvents();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/admin/dashboard/upcoming-events" },
      adminUpcomingEventsResponseSchema,
    );
  });
});
