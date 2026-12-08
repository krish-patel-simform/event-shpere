"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { calendarApiService } from "../api/calendar-api.service";
import type { CalendarStatusDto } from "../schemas/calendar.schemas";
import { calendarQueryKeys } from "./calendar-cache";

/** Is the Google Calendar connected, as which account, and does it need a reconnect (GET /google/status). */
export function useGetCalendarStatus() {
  return useQuery<CalendarStatusDto, ApiError>({
    queryKey: calendarQueryKeys.status,
    queryFn: () => calendarApiService.getStatus(),
  });
}
