import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  speakerKpisSchema,
  speakerRegistrationsChartSchema,
  speakerTodosResponseSchema,
} from "../../schemas/speaker-dashboard.schemas";
import { speakerDashboardApiService } from "../speaker-dashboard-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("speakerDashboardApiService", () => {
  it("getKpis reads the KPI route once for every card, parsed with the KPI schema, and sends no id", () => {
    speakerDashboardApiService.getKpis();

    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/speaker/dashboard/kpis" },
      speakerKpisSchema,
    );
  });

  it("getRegistrationsChart reads the chart route, parsed with the chart schema", () => {
    speakerDashboardApiService.getRegistrationsChart();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/speaker/dashboard/registrations-chart" },
      speakerRegistrationsChartSchema,
    );
  });

  it("getTodos reads the to-do route, parsed with the list schema", () => {
    speakerDashboardApiService.getTodos();

    expect(apiRequest).toHaveBeenCalledWith(
      { method: "GET", url: "/speaker/dashboard/todos" },
      speakerTodosResponseSchema,
    );
  });
});

describe("the speaker dashboard schemas (the contract the client enforces)", () => {
  it("accept a to-do of each kind and refuse an unknown kind", () => {
    expect(
      speakerTodosResponseSchema.safeParse([
        { kind: "complete_profile" },
        {
          kind: "prepare_poll",
          sessionId: "22222222-2222-4222-8222-222222222222",
          sessionTitle: "Scaling Next.js",
          startAt: "2026-12-20T04:30:00.000Z",
          timezone: "Asia/Kolkata",
        },
      ]).success,
    ).toBe(true);
    expect(
      speakerTodosResponseSchema.safeParse([{ kind: "upload_slides" }]).success,
    ).toBe(false);
  });

  it("refuse a negative count and a day that is not a date", () => {
    expect(
      speakerKpisSchema.safeParse({
        upcomingSessions: -1,
        draftSessions: 0,
        registrations: 0,
        registrationsThisWeek: 0,
      }).success,
    ).toBe(false);
    expect(
      speakerRegistrationsChartSchema.safeParse({
        days: [{ date: "yesterday", total: 1 }],
      }).success,
    ).toBe(false);
  });
});
