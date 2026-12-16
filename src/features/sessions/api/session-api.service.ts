// Calls to the organizer's sessions API, built on the shared axios instance. React Query hooks
// (../hooks) wrap these; components use the hooks. Every answer is parsed with the same schema the
// server responds with. A session always lives under its event: /events/[eventId]/sessions/...
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import { fileUploadRequest } from "../../../core/api-client/file-upload";
import { SESSION_COVER_FORM_FIELD } from "../constants";
import {
  adminSessionsMetaSchema,
  adminSessionsResponseSchema,
  type AdminSessionDto,
  type AdminSessionsMeta,
  type ListAdminSessionsRequest,
} from "../schemas/admin-sessions.schemas";
import {
  mySessionDetailSchema,
  mySessionsMetaSchema,
  mySessionsResponseSchema,
  type ListMySessionsRequest,
  type MySessionDetailDto,
  type MySessionDto,
  type MySessionsMeta,
} from "../schemas/my-sessions.schemas";
import {
  sessionContentResponseSchema,
  sessionCoverResponseSchema,
  type SessionContentDto,
  type SessionCoverDto,
  type UpdateSessionContentRequest,
} from "../schemas/session-content.schemas";
import {
  publicSessionDetailSchema,
  type PublicSessionDetailDto,
} from "../schemas/session-public.schemas";
import {
  speakerScheduleDaysSchema,
  speakerScheduleSchema,
  type ScheduleDayDto,
  type ScheduleItemDto,
  type SpeakerScheduleDaysRequest,
  type SpeakerScheduleRequest,
} from "../schemas/speaker-schedule.schemas";
import {
  sessionListResponseSchema,
  sessionResponseSchema,
  type CreateSessionRequest,
  type ReplaceSessionSpeakersRequest,
  type SessionDto,
  type UpdateSessionRequest,
} from "../schemas/sessions.schemas";

const sessionsUrl = (eventId: string) => `/events/${eventId}/sessions`;
const sessionUrl = (eventId: string, sessionId: string) =>
  `${sessionsUrl(eventId)}/${sessionId}`;

export const sessionApiService = {
  /** Every session of the event, earliest first (404 if the event is not the caller's). */
  listForEvent(eventId: string): Promise<SessionDto[]> {
    return apiRequest(
      { method: "GET", url: sessionsUrl(eventId) },
      sessionListResponseSchema,
    );
  },

  /**
   * One page of the sessions the signed-in speaker presents, across events, by the "My sessions"
   * controls (tab, search, event, format, sort, page). `meta` also carries the count of every tab
   * and the events for the Event select. 403 for someone who is not a speaker.
   */
  listMine(
    query: ListMySessionsRequest = {},
  ): Promise<{ items: MySessionDto[]; meta: MySessionsMeta }> {
    return apiRequestPage(
      { method: "GET", url: "/me/speaker-sessions", params: query },
      mySessionsResponseSchema,
      mySessionsMetaSchema,
    );
  },

  /**
   * The IST days that have a session in the speaker's schedule, with how many: the dots on the
   * calendar of "My schedule". `scope` = `mine` (default) or `programme`. 403 for someone who is
   * not a speaker.
   */
  listScheduleDays(
    query: SpeakerScheduleDaysRequest = {},
  ): Promise<ScheduleDayDto[]> {
    return apiRequest(
      { method: "GET", url: "/me/speaker-schedule/days", params: query },
      speakerScheduleDaysSchema,
    );
  },

  /**
   * One IST day of the speaker's schedule, earliest first (an empty list for a day with no
   * sessions). 400 for a `date` that is not a real day, 403 for someone who is not a speaker.
   */
  getScheduleDay(query: SpeakerScheduleRequest): Promise<ScheduleItemDto[]> {
    return apiRequest(
      { method: "GET", url: "/me/speaker-schedule", params: query },
      speakerScheduleSchema,
    );
  },

  /**
   * One page of every session of every event, for the admin's "Manage sessions", by that page's
   * controls (tab, search, event, organizer, format, type, page). `meta` also carries the count of
   * every tab. Read-only. 403 for anyone who is not an admin.
   */
  listAll(
    query: ListAdminSessionsRequest = {},
  ): Promise<{ items: AdminSessionDto[]; meta: AdminSessionsMeta }> {
    return apiRequestPage(
      { method: "GET", url: "/admin/sessions", params: query },
      adminSessionsResponseSchema,
      adminSessionsMetaSchema,
    );
  },

  /**
   * One of the signed-in speaker's own sessions, for its page: facts, everyone presenting, seats,
   * the last days of bookings and, once over, the check-in count. 404 for a session that is not
   * theirs (or does not exist), 403 for someone who is not a speaker.
   */
  getMine(sessionId: string): Promise<MySessionDetailDto> {
    return apiRequest(
      { method: "GET", url: `/me/speaker-sessions/${sessionId}` },
      mySessionDetailSchema,
    );
  },

  /** One session (404 if it is not in this event). */
  get(eventId: string, sessionId: string): Promise<SessionDto> {
    return apiRequest(
      { method: "GET", url: sessionUrl(eventId, sessionId) },
      sessionResponseSchema,
    );
  },

  /**
   * One session's public page, by the event's public link and the session's id (open to guests).
   * 404 when it is not public: a draft event, a draft or cancelled session, another event's.
   */
  getPublic(slug: string, sessionId: string): Promise<PublicSessionDetailDto> {
    return apiRequest(
      { method: "GET", url: `/events/slug/${slug}/sessions/${sessionId}` },
      publicSessionDetailSchema,
    );
  },

  /**
   * Adds a session with its speakers. 409 `HALL_BUSY` (with the busy times in `details`) when the
   * hall is taken, 409 `SPEAKER_BUSY` (with the speaker and the busy times) when a speaker is on
   * another session at that time, 409 `HALL_INACTIVE`, 400 when a speaker does not exist, 503 `CMS_UNAVAILABLE`
   * when its content entry could not be created.
   */
  create(eventId: string, body: CreateSessionRequest): Promise<SessionDto> {
    return apiRequest(
      { method: "POST", url: sessionsUrl(eventId), data: body },
      sessionResponseSchema,
    );
  },

  /**
   * Edits or moves a session: only the fields in the body change, and `null` clears the hall or
   * the join link. 409 with a code when the session cannot take the change (`HALL_BUSY`,
   * `SPEAKER_BUSY`, `SESSION_CANCELLED`, `SESSION_ENDED`, `SESSION_HAS_BOOKINGS`, `HALL_TOO_SMALL`).
   */
  update(
    eventId: string,
    sessionId: string,
    body: UpdateSessionRequest,
  ): Promise<SessionDto> {
    return apiRequest(
      { method: "PATCH", url: sessionUrl(eventId, sessionId), data: body },
      sessionResponseSchema,
    );
  },

  /** Replaces who presents the session: the whole list is sent, whoever is not in it is removed. */
  replaceSpeakers(
    eventId: string,
    sessionId: string,
    body: ReplaceSessionSpeakersRequest,
  ): Promise<SessionDto> {
    return apiRequest(
      {
        method: "PUT",
        url: `${sessionUrl(eventId, sessionId)}/speakers`,
        data: body,
      },
      sessionResponseSchema,
    );
  },

  /** Cancels the session (final): its hall is free again and its seats are cancelled. */
  cancel(eventId: string, sessionId: string): Promise<SessionDto> {
    return apiRequest(
      { method: "POST", url: `${sessionUrl(eventId, sessionId)}/cancel` },
      sessionResponseSchema,
    );
  },

  /** The session's text content and cover (Strapi). */
  getContent(eventId: string, sessionId: string): Promise<SessionContentDto> {
    return apiRequest(
      { method: "GET", url: `${sessionUrl(eventId, sessionId)}/content` },
      sessionContentResponseSchema,
    );
  },

  /** Saves the text content. Only the fields in the body change. */
  updateContent(
    eventId: string,
    sessionId: string,
    body: UpdateSessionContentRequest,
  ): Promise<SessionContentDto> {
    return apiRequest(
      {
        method: "PATCH",
        url: `${sessionUrl(eventId, sessionId)}/content`,
        data: body,
      },
      sessionContentResponseSchema,
    );
  },

  /** Sets or replaces the cover image. */
  uploadCover(
    eventId: string,
    sessionId: string,
    file: File,
  ): Promise<SessionCoverDto> {
    return apiRequest(
      fileUploadRequest(
        `${sessionUrl(eventId, sessionId)}/cover`,
        SESSION_COVER_FORM_FIELD,
        file,
      ),
      sessionCoverResponseSchema,
    );
  },

  /** Removes the cover image (204, no body). */
  deleteCover(eventId: string, sessionId: string): Promise<void> {
    return apiRequest({
      method: "DELETE",
      url: `${sessionUrl(eventId, sessionId)}/cover`,
    });
  },
};
