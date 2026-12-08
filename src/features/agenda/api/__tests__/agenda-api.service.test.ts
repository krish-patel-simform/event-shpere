import { apiRequest } from "../../../../core/api-client/base-api.service";
import {
  agendaItemListSchema,
  agendaItemSchema,
  plannableSessionListSchema,
} from "../../schemas/agenda.schemas";
import { agendaApiService } from "../agenda-api.service";

jest.mock("../../../../core/api-client/base-api.service", () => ({
  apiRequest: jest.fn(),
}));
// apiRequest has two overloads (with and without a schema); the mock answers like the first.
const request = jest.mocked(
  apiRequest as (...args: unknown[]) => Promise<unknown>,
);

const sessionId = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

beforeEach(() => jest.clearAllMocks());

describe("agendaApiService", () => {
  it("listAgenda GETs the whole agenda, or one day, and parses the rows", () => {
    void agendaApiService.listAgenda();
    expect(request).toHaveBeenLastCalledWith(
      { method: "GET", url: "/me/agenda", params: { date: undefined } },
      agendaItemListSchema,
    );

    void agendaApiService.listAgenda("2026-12-09");
    expect(request).toHaveBeenLastCalledWith(
      { method: "GET", url: "/me/agenda", params: { date: "2026-12-09" } },
      agendaItemListSchema,
    );
  });

  it("addToAgenda POSTs only the session id (never a user id)", () => {
    void agendaApiService.addToAgenda(sessionId);

    expect(request).toHaveBeenCalledWith(
      { method: "POST", url: "/me/agenda", data: { sessionId } },
      agendaItemSchema,
    );
  });

  it("removeFromAgenda DELETEs by session id and has no body to parse", () => {
    void agendaApiService.removeFromAgenda(sessionId);

    expect(request).toHaveBeenCalledWith({
      method: "DELETE",
      url: `/me/agenda/${sessionId}`,
    });
  });

  it("reorderAgenda PUTs the ids in order, and parses the group", () => {
    void agendaApiService.reorderAgenda([sessionId, "x"]);

    expect(request).toHaveBeenCalledWith(
      {
        method: "PUT",
        url: "/me/agenda/order",
        data: { sessionIds: [sessionId, "x"] },
      },
      agendaItemListSchema,
    );
  });

  it("listPlannableSessions GETs the sessions the user can plan", () => {
    void agendaApiService.listPlannableSessions({ q: "react" });

    expect(request).toHaveBeenCalledWith(
      { method: "GET", url: "/me/sessions", params: { q: "react" } },
      plannableSessionListSchema,
    );
  });
});
