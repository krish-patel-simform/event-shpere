"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/**
 * Gets "Ready to publish?": the checklist of the organizer's draft closest to launch. `data` is
 * null when no draft is waiting (a finished load, not a missing one).
 */
export function useGetPublishReadiness() {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.publishReadiness,
    queryFn: () => organizerDashboardApiService.getPublishReadiness(),
  });
}
