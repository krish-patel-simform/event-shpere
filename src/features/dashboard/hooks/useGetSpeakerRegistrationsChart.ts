"use client";

import { useQuery } from "@tanstack/react-query";
import { speakerDashboardApiService } from "../api/speaker-dashboard-api.service";
import { speakerDashboardQueryKeys } from "./speaker-dashboard-query-keys";

/** Gets the running total of bookings across the speaker's sessions for the last 14 days. */
export function useGetSpeakerRegistrationsChart() {
  return useQuery({
    queryKey: speakerDashboardQueryKeys.registrationsChart,
    queryFn: () => speakerDashboardApiService.getRegistrationsChart(),
  });
}
