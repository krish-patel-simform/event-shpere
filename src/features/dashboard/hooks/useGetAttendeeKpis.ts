"use client";

import { useQuery } from "@tanstack/react-query";
import { attendeeDashboardApiService } from "../api/attendee-dashboard-api.service";
import { attendeeDashboardQueryKeys } from "./attendee-dashboard-query-keys";

/** Gets every KPI card of the attendee dashboard in one request. */
export function useGetAttendeeKpis() {
  return useQuery({
    queryKey: attendeeDashboardQueryKeys.kpis,
    queryFn: () => attendeeDashboardApiService.getKpis(),
  });
}
