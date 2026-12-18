// Calls to the announcements API, built on the shared axios instance. The React Query hook
// (../hooks) wraps these; components use the hook. The body is checked BEFORE it is sent and the
// answer is parsed with the same Zod schema the server responds with. The request names the event
// and the text, never the audience: who is told is decided on the server.
import { apiRequest } from "../../../core/api-client/base-api.service";
import {
  sendAnnouncementBody,
  sendAnnouncementResultSchema,
  type SendAnnouncementInput,
  type SendAnnouncementResultDto,
} from "../schemas/announcement.schema";

export const announcementApiService = {
  /**
   * Sends an announcement to everyone registered for the event and answers how many people were
   * told. 404 for an event that is not the organizer's, 409 for a draft or an event that is over,
   * 429 when one was just sent for the event (or the daily pace is used).
   */
  send(
    eventId: string,
    input: SendAnnouncementInput,
  ): Promise<SendAnnouncementResultDto> {
    return apiRequest(
      {
        method: "POST",
        url: `/events/${encodeURIComponent(eventId)}/announcements`,
        data: sendAnnouncementBody.parse(input),
      },
      sendAnnouncementResultSchema,
    );
  },
};
