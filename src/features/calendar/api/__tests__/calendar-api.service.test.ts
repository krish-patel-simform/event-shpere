import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  calendarStatusSchema,
  connectUrlSchema,
  removeEventsResultSchema,
  syncResultSchema,
} from "../../schemas/calendar.schemas";
import { calendarApiService } from "../calendar-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));
// apiRequest has two overloads (with and without a schema); the mock answers like the first.
const request = jest.mocked(
  apiRequest as (...args: unknown[]) => Promise<unknown>,
);

beforeEach(() => jest.clearAllMocks());

describe("calendarApiService", () => {
  it("getStatus GETs the status and parses it", () => {
    void calendarApiService.getStatus();
    expect(request).toHaveBeenCalledWith(
      { method: "GET", url: "/google/status" },
      calendarStatusSchema,
    );
  });

  it("startConnect POSTs with no body and parses the Google address", () => {
    void calendarApiService.startConnect();
    expect(request).toHaveBeenCalledWith(
      { method: "POST", url: "/google/connect" },
      connectUrlSchema,
    );
  });

  it("syncAgenda POSTs with no body, so nobody can ask for another person's agenda", () => {
    void calendarApiService.syncAgenda();
    expect(request).toHaveBeenCalledWith(
      { method: "POST", url: "/google/sync" },
      syncResultSchema,
    );
  });

  it("removeEvents DELETEs the events and parses the counts", () => {
    void calendarApiService.removeEvents();
    expect(request).toHaveBeenCalledWith(
      { method: "DELETE", url: "/google/events" },
      removeEventsResultSchema,
    );
  });

  it("disconnect DELETEs the connection and has no body to parse", () => {
    void calendarApiService.disconnect();
    expect(request).toHaveBeenCalledWith({
      method: "DELETE",
      url: "/google/connection",
    });
  });
});

describe("the response contract", () => {
  it("refuses a status that says connected but has no email", () => {
    expect(
      calendarStatusSchema.safeParse({ connected: true, status: "connected" })
        .success,
    ).toBe(false);
  });

  it("accepts both shapes of status", () => {
    expect(calendarStatusSchema.parse({ connected: false })).toEqual({
      connected: false,
    });
    expect(
      calendarStatusSchema.safeParse({
        connected: true,
        googleEmail: "riya@gmail.com",
        status: "needs_reconnect",
        autoSync: false,
        connectedAt: "2026-12-08T10:00:00.000Z",
      }).success,
    ).toBe(true);
  });
});
