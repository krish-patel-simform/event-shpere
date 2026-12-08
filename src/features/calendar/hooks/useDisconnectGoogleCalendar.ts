"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { calendarApiService } from "../api/calendar-api.service";
import { invalidateCalendarStatus } from "./calendar-cache";

/** Disconnects the Google Calendar (DELETE /google/connection). Events already in Google stay. */
export function useDisconnectGoogleCalendar() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError>({
    mutationFn: () => calendarApiService.disconnect(),
    onSettled: () => invalidateCalendarStatus(queryClient),
  });
}
