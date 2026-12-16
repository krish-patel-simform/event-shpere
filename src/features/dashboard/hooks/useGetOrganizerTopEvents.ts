"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/** Gets "My events": the organizer's 5 events with the most registrations. */
export function useGetOrganizerTopEvents() {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.topEvents,
    queryFn: () => organizerDashboardApiService.getTopEvents(),
  });
}
