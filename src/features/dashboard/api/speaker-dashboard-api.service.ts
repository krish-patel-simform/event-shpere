// Calls to the speaker dashboard API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. One call per dashboard block: the page sends
// them together, so each block shows as soon as its own answer arrives. None takes an id: whose
// numbers these are comes from the login. The speaker's sessions list and the next-session banner
// use the sessions feature's own call (GET /api/me/speaker-sessions), not one here.
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  speakerKpisSchema,
  speakerRegistrationsChartSchema,
  speakerTodosResponseSchema,
  type SpeakerKpisDto,
  type SpeakerRegistrationsChartDto,
  type SpeakerTodoDto,
} from "../schemas/speaker-dashboard.schemas";

export const speakerDashboardApiService = {
  /** Every KPI card in one request. */
  getKpis(): Promise<SpeakerKpisDto> {
    return apiRequest(
      { method: "GET", url: "/speaker/dashboard/kpis" },
      speakerKpisSchema,
    );
  },

  /** The running total of bookings across the speaker's sessions, last 14 days. */
  getRegistrationsChart(): Promise<SpeakerRegistrationsChartDto> {
    return apiRequest(
      { method: "GET", url: "/speaker/dashboard/registrations-chart" },
      speakerRegistrationsChartSchema,
    );
  },

  /** The open to-dos: complete the profile, prepare a poll for a session that has none. */
  getTodos(): Promise<SpeakerTodoDto[]> {
    return apiRequest(
      { method: "GET", url: "/speaker/dashboard/todos" },
      speakerTodosResponseSchema,
    );
  },
};
