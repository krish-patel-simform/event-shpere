"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import type { ScheduleScope } from "../schemas/speaker-schedule.schemas";
import { scheduleDayQueryOptions } from "./speaker-schedule-queries";

/**
 * One IST day of the speaker's schedule (route GET /me/speaker-schedule). The day and the scope
 * are part of the key, so choosing another day is a new query: the page shows the skeleton, never
 * the previous day's rows. A day opened (or fetched ahead) while online is kept on the device, so
 * it opens offline. A 403 (not a speaker) is a final answer, so it is not retried.
 */
export function useGetSpeakerScheduleDay(date: string, scope: ScheduleScope) {
  return useQuery({
    ...scheduleDayQueryOptions(date, scope),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
