"use client";

import { useQuery } from "@tanstack/react-query";
import { adminDashboardApiService } from "../api/admin-dashboard-api.service";
import { adminDashboardQueryKeys } from "./admin-dashboard-query-keys";

/**
 * Gets the dashboard's approval queue: the first few waiting organizers and how many wait in
 * all. Until it answers, `isPending` is true and the block shows its skeleton.
 */
export function useGetPendingOrganizers() {
  return useQuery({
    queryKey: adminDashboardQueryKeys.pendingOrganizers,
    queryFn: () => adminDashboardApiService.getPendingOrganizers(),
  });
}
