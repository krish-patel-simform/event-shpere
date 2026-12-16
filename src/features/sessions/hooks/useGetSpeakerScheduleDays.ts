"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import type { ScheduleScope } from "../schemas/speaker-schedule.schemas";
import { scheduleDaysQueryOptions } from "./speaker-schedule-queries";

/**
 * The IST days that have a session in the speaker's schedule (route GET
 * /me/speaker-schedule/days), for the dots on the calendar. The scope is part of the key, so
 * switching to "Full programme" is a new query and shows the skeleton. Kept on the device, so it
 * opens offline. A 403 (not a speaker) is a final answer, so it is not retried.
 */
export function useGetSpeakerScheduleDays(scope: ScheduleScope) {
  return useQuery({
    ...scheduleDaysQueryOptions(scope),
    retry: (failureCount, error) =>
      !(error instanceof ApiError && error.status === 403) && failureCount < 2,
  });
}
