// Calls to the attendee dashboard API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. None takes an id: whose numbers these are comes
// from the login. The next event and "My events" use the registrations feature's own call
// (GET /api/me/registrations) and today's schedule the agenda feature's (GET /api/me/agenda), not
// ones here.
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  attendeeKpisSchema,
  type AttendeeKpisDto,
} from "../schemas/attendee-dashboard.schemas";

export const attendeeDashboardApiService = {
  /** Every KPI card in one request. */
  getKpis(): Promise<AttendeeKpisDto> {
    return apiRequest(
      { method: "GET", url: "/me/dashboard/kpis" },
      attendeeKpisSchema,
    );
  },
};
