"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { calendarApiService } from "../api/calendar-api.service";
import type { RemoveEventsResultDto } from "../schemas/calendar.schemas";
import { invalidateCalendarStatus } from "./calendar-cache";

/** Deletes the events EventSphere created in Google (DELETE /google/events). The agenda stays. */
export function useRemoveGoogleCalendarEvents() {
  const queryClient = useQueryClient();
  return useMutation<RemoveEventsResultDto, ApiError>({
    mutationFn: () => calendarApiService.removeEvents(),
    onError: () => invalidateCalendarStatus(queryClient),
  });
}
