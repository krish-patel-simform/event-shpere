import { apiRequestPage } from "../../../../core/api-client/base-api.service";
import {
  earningsEventsMetaSchema,
  earningsEventsResponseSchema,
} from "../../schemas/earnings-events.schemas";
import { earningsApiService } from "../earnings-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
  apiRequestPage: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe("earningsApiService.listEventEarnings", () => {
  it("reads one page of the organizer's events, and parses both the rows and the meta with the totals", () => {
    earningsApiService.listEventEarnings({
      period: "90_days",
      search: "summit",
      page: 2,
      pageSize: 25,
    });

    expect(apiRequestPage).toHaveBeenCalledWith(
      {
        method: "GET",
        url: "/organizer/earnings/events",
        params: { period: "90_days", search: "summit", page: 2, pageSize: 25 },
      },
      earningsEventsResponseSchema,
      earningsEventsMetaSchema,
    );
  });

  it("leaves an empty search out of the URL, and never sends an organizer id", () => {
    earningsApiService.listEventEarnings({
      period: "30_days",
      search: "",
      page: 1,
      pageSize: 10,
    });

    const [config] = jest.mocked(apiRequestPage).mock.calls[0];
    expect(config.params).toEqual({
      period: "30_days",
      search: undefined,
      page: 1,
      pageSize: 10,
    });
    expect(Object.keys(config.params)).not.toContain("organizerId");
  });
});
