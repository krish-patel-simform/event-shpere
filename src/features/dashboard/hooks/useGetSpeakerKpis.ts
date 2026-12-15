"use client";

import { useQuery } from "@tanstack/react-query";
import { speakerDashboardApiService } from "../api/speaker-dashboard-api.service";
import { speakerDashboardQueryKeys } from "./speaker-dashboard-query-keys";

/** Gets every KPI card of the speaker dashboard in one request. */
export function useGetSpeakerKpis() {
  return useQuery({
    queryKey: speakerDashboardQueryKeys.kpis,
    queryFn: () => speakerDashboardApiService.getKpis(),
  });
}
