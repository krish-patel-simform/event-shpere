"use client";

import { useQuery } from "@tanstack/react-query";
import { speakerDashboardApiService } from "../api/speaker-dashboard-api.service";
import { speakerDashboardQueryKeys } from "./speaker-dashboard-query-keys";

/** Gets the speaker's open to-dos (worked out by the server from real data). */
export function useGetSpeakerTodos() {
  return useQuery({
    queryKey: speakerDashboardQueryKeys.todos,
    queryFn: () => speakerDashboardApiService.getTodos(),
  });
}
