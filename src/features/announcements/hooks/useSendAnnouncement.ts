"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { announcementApiService } from "../api/announcement-api.service";
import type {
  SendAnnouncementInput,
  SendAnnouncementResultDto,
} from "../schemas/announcement.schema";

/**
 * Sends an announcement for one event (the variable is the text; the event is the hook's argument).
 * Nothing is cached or refreshed: the people told see it in their own notification center.
 */
export function useSendAnnouncement(eventId: string) {
  return useMutation<
    SendAnnouncementResultDto,
    ApiError,
    SendAnnouncementInput
  >({
    // Wrapped, so the service gets the event and the text (React Query adds a second argument).
    mutationFn: (input) => announcementApiService.send(eventId, input),
  });
}
