"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import type { AnalyticsRangeRequest } from "../schemas/organizer-analytics.schemas";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/**
 * Gets voters per poll for the polls that opened in a range (none = the last 30 days). A new
 * range is a new query, so the chart shows the skeleton, never the previous range.
 */
export function useGetOrganizerPollParticipation(
  range: AnalyticsRangeRequest = {},
) {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.pollParticipation(
      range.from,
      range.to,
    ),
    queryFn: () => organizerDashboardApiService.getPollParticipation(range),
  });
}
