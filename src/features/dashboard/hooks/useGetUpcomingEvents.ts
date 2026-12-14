"use client";

import { useQuery } from "@tanstack/react-query";
import { adminDashboardApiService } from "../api/admin-dashboard-api.service";
import { adminDashboardQueryKeys } from "./admin-dashboard-query-keys";

/** Gets the dashboard's "Upcoming events": the next 5 by start date, whoever organizes them. */
export function useGetUpcomingEvents() {
  return useQuery({
    queryKey: adminDashboardQueryKeys.upcomingEvents,
    queryFn: () => adminDashboardApiService.getUpcomingEvents(),
  });
}
