// Calls to the agenda API, built on the shared axios instance. React Query hooks (../hooks) wrap
// these; components use the hooks. Every answer is parsed with the same Zod schema the server
// responds with. No request sends a user id: "me" is always the login (httpOnly cookie).
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  agendaItemListSchema,
  agendaItemSchema,
  plannableSessionListSchema,
  type AgendaItemDto,
  type PlannableSessionDto,
} from "../schemas/agenda.schemas";

export const agendaApiService = {
  /**
   * The signed-in user's whole agenda, across all events, in agenda order. Pass `date`
   * ("2026-12-09") for one UTC day only.
   */
  listAgenda(date?: string): Promise<AgendaItemDto[]> {
    return apiRequest(
      { method: "GET", url: "/me/agenda", params: { date } },
      agendaItemListSchema,
    );
  },

  /** Puts a session in the agenda (also fine when it is already there). */
  addToAgenda(sessionId: string): Promise<AgendaItemDto> {
    return apiRequest(
      { method: "POST", url: "/me/agenda", data: { sessionId } },
      agendaItemSchema,
    );
  },

  /** Takes a session out of the agenda. */
  removeFromAgenda(sessionId: string): Promise<void> {
    return apiRequest({
      method: "DELETE",
      url: `/me/agenda/${encodeURIComponent(sessionId)}`,
    });
  },

  /**
   * Ranks ONE clash group: the ids of all its sessions, first choice first. Answers the group in
   * its new order.
   */
  reorderAgenda(sessionIds: string[]): Promise<AgendaItemDto[]> {
    return apiRequest(
      { method: "PUT", url: "/me/agenda/order", data: { sessionIds } },
      agendaItemListSchema,
    );
  },

  /**
   * The sessions the person can still plan: events they are registered for that have not ended,
   * from today to one month ahead. `date` narrows to one day, `q` searches (never both).
   */
  listPlannableSessions(
    params: { date?: string; q?: string } = {},
  ): Promise<PlannableSessionDto[]> {
    return apiRequest(
      { method: "GET", url: "/me/sessions", params },
      plannableSessionListSchema,
    );
  },
};
