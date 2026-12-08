"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { calendarApiService } from "../api/calendar-api.service";
import type { SyncResultDto } from "../schemas/calendar.schemas";
import { invalidateCalendarStatus } from "./calendar-cache";

/** Makes the Google Calendar match the agenda (POST /google/sync). */
export function useSyncAgendaToGoogle() {
  const queryClient = useQueryClient();
  return useMutation<SyncResultDto, ApiError>({
    mutationFn: () => calendarApiService.syncAgenda(),
    // A 409 "reconnect required" means the status changed on the server: read it again.
    onError: () => invalidateCalendarStatus(queryClient),
  });
}
