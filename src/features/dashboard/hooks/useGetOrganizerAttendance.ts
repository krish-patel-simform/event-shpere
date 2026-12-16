"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import type { AnalyticsRangeRequest } from "../schemas/organizer-analytics.schemas";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/**
 * Gets registered against checked in, per event, for a range (none = the last 30 days). A new
 * range is a new query, so the chart shows the skeleton, never the previous range.
 */
export function useGetOrganizerAttendance(range: AnalyticsRangeRequest = {}) {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.attendance(range.from, range.to),
    queryFn: () => organizerDashboardApiService.getAttendance(range),
  });
}
