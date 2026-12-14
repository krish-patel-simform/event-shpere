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
    // This is a side card of My agenda, not the page. It is never saved offline (it is personal and
    // live), so it is EXPECTED to fail without a connection, and that must not count as "this page
    // cannot load": OfflineGuard would hide the whole agenda, which is available from the device, and
    // would ask for this status again every few seconds for as long as the person stayed offline.
    meta: { offlineOk: true },
    // Offline, React Query would PAUSE this query and the card would say "Checking Google
    // Calendar…" for ever. Sent anyway, it fails at once and the card says it needs a connection.
    networkMode: "always",
  });
}
