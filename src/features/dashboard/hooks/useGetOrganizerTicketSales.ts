"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerDashboardApiService } from "../api/organizer-dashboard-api.service";
import type { AnalyticsRangeRequest } from "../schemas/organizer-analytics.schemas";
import { organizerDashboardQueryKeys } from "./organizer-dashboard-query-keys";

/**
 * Gets ticket sales per day for a range (none = the last 30 days). A new range is a new query:
 * it is `isPending` until its own numbers arrive, so the chart shows the skeleton and never the
 * previous range (no `placeholderData` on purpose).
 */
export function useGetOrganizerTicketSales(range: AnalyticsRangeRequest = {}) {
  return useQuery({
    queryKey: organizerDashboardQueryKeys.ticketSales(range.from, range.to),
    queryFn: () => organizerDashboardApiService.getTicketSales(range),
  });
}
