"use client";

import { useQuery } from "@tanstack/react-query";
import { adminDashboardApiService } from "../api/admin-dashboard-api.service";
import { adminDashboardQueryKeys } from "./admin-dashboard-query-keys";

/** Gets the sign-ups chart, events by status and accounts by role in one request. */
export function useGetAdminCharts() {
  return useQuery({
    queryKey: adminDashboardQueryKeys.charts,
    queryFn: () => adminDashboardApiService.getCharts(),
  });
}
