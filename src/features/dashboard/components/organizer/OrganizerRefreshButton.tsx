"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { RefreshButton } from "@/src/core/ui";
import { organizerDashboardQueryKeys } from "../../hooks/organizer-dashboard-query-keys";

/**
 * "Refresh" for the whole organizer dashboard (DASH-8): reads every block again (the KPI cards,
 * the registrations chart, "Ready to publish?", "My events" and the three analytics charts), not
 * just the one the organizer is looking at. The figures stay on screen while they are read again;
 * the button shows a spinner and is off until the last answer is in.
 */
export function OrganizerRefreshButton() {
  const queryClient = useQueryClient();
  const fetching = useIsFetching({
    queryKey: organizerDashboardQueryKeys.all,
  });

  return (
    <RefreshButton
      refreshing={fetching > 0}
      onRefresh={() =>
        void queryClient.invalidateQueries({
          queryKey: organizerDashboardQueryKeys.all,
        })
      }
    />
  );
}
