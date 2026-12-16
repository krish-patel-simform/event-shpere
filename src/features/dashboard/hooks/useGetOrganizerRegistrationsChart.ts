"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/** Gets registrations per day (last 14 days) and the change against the 14 days before. */
export function useGetOrganizerRegistrationsChart() {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.registrationsChart,
    queryFn: () => organizerDashboardApiService.getRegistrationsChart(),
  });
}
