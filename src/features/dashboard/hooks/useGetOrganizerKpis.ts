"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/** Gets every KPI card of the organizer dashboard in one request. */
export function useGetOrganizerKpis() {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.kpis,
    queryFn: () => organizerDashboardApiService.getKpis(),
  });
}
