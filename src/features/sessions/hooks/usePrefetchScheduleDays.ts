"use client";

import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type {
  ScheduleDayDto,
  ScheduleScope,
} from "../schemas/speaker-schedule.schemas";
import { scheduleDayQueryOptions } from "./speaker-schedule-queries";

/** How many of the next days with sessions are fetched ahead (today counts). */
export const PREFETCH_DAYS = 7;

/** A day fetched ahead is not asked again for this long (a page opened again is not a new request). */
const PREFETCH_FRESH_MS = 5 * 60_000;

/**
 * Fetches the next few days that have sessions, so they are on the device (the schedule's queries
 * are kept in IndexedDB, see speakerSchedulePersistRule) and open offline even if the speaker never
 * clicked them. Only while online: offline there is nothing to fetch, and the day the page shows
 * has its own query. A failed request is ignored (prefetchQuery never throws): the day is simply
 * not saved, and the day card says so when opened offline.
 *
 * `days` is the calendar's list (oldest first, "2026-12-09"), `today` an IST day key.
 */
export function usePrefetchScheduleDays(
  scope: ScheduleScope,
  days: readonly ScheduleDayDto[] | undefined,
  today: string,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!days || !onlineManager.isOnline()) return;
    const upcoming = days
      .map((day) => day.date)
      .filter((date) => date >= today)
      .slice(0, PREFETCH_DAYS);
    for (const date of upcoming) {
      void queryClient.prefetchQuery({
        ...scheduleDayQueryOptions(date, scope),
        staleTime: PREFETCH_FRESH_MS,
      });
    }
  }, [queryClient, scope, days, today]);
}
