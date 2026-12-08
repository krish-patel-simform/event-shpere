// Calls to the Google Calendar API routes, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. Every answer is parsed with the same Zod schema
// the server responds with. No request sends a user id or a token: "me" is the login cookie, and
// Google's tokens never leave the server.
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  calendarStatusSchema,
  connectUrlSchema,
  removeEventsResultSchema,
  syncResultSchema,
  type CalendarStatusDto,
  type ConnectUrlDto,
  type RemoveEventsResultDto,
  type SyncResultDto,
} from "../schemas/calendar.schemas";

export const calendarApiService = {
  /** Is the Google Calendar connected, as which account, and does it need a reconnect. */
  getStatus(): Promise<CalendarStatusDto> {
    return apiRequest(
      { method: "GET", url: "/google/status" },
      calendarStatusSchema,
    );
  },

  /** Starts connecting: answers the Google consent page the browser must go to. */
  startConnect(): Promise<ConnectUrlDto> {
    return apiRequest(
      { method: "POST", url: "/google/connect" },
      connectUrlSchema,
    );
  },

  /** Makes the Google Calendar match the agenda's first choices. */
  syncAgenda(): Promise<SyncResultDto> {
    return apiRequest(
      { method: "POST", url: "/google/sync" },
      syncResultSchema,
    );
  },

  /** Deletes the events EventSphere created in Google. The agenda is not touched. */
  removeEvents(): Promise<RemoveEventsResultDto> {
    return apiRequest(
      { method: "DELETE", url: "/google/events" },
      removeEventsResultSchema,
    );
  },

  /** Disconnects. Events already in Google stay there. */
  disconnect(): Promise<void> {
    return apiRequest({ method: "DELETE", url: "/google/connection" });
  },
};
