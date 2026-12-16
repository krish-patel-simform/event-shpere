import { queryOptions } from "@tanstack/react-query";
import { PERSIST_MAX_AGE_MS } from "../../../core/pwa/query-persistence";
import { sessionApiService } from "../api/session-api.service";
import type { ScheduleScope } from "../schemas/speaker-schedule.schemas";
import { sessionQueryKeys } from "./session-cache";

// The two queries of "My schedule", defined once so the hooks and the fetch-ahead use the same key,
// the same request and the same cache lifetime. Both are kept on the device (see
// speakerSchedulePersistRule): not forgotten from memory before the stored copy expires, or the next
// save would drop it from the store.

/** The days that have sessions: the calendar's dots. */
export function scheduleDaysQueryOptions(scope: ScheduleScope) {
  return queryOptions({
    queryKey: sessionQueryKeys.scheduleDays(scope),
    queryFn: () => sessionApiService.listScheduleDays({ scope }),
    gcTime: PERSIST_MAX_AGE_MS,
    // Opened offline before it was ever saved, the offline message says what is missing.
    meta: { offlineSubject: "schedule" },
  });
}

/** One day's sessions. */
export function scheduleDayQueryOptions(date: string, scope: ScheduleScope) {
  return queryOptions({
    queryKey: sessionQueryKeys.scheduleDay(scope, date),
    queryFn: () => sessionApiService.getScheduleDay({ date, scope }),
    gcTime: PERSIST_MAX_AGE_MS,
    // A day that was never saved is expected to fail offline: the day card says so itself, and the
    // calendar around it (which is saved) must stay, so this must not blank the whole page.
    meta: { offlineOk: true },
  });
}
