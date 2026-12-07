"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { agendaApiService } from "../api/agenda-api.service";
import type { PlannableSessionDto } from "../schemas/agenda.schemas";
import { agendaQueryKeys } from "./agenda-cache";

/**
 * Every session the user can still plan, from today to a month ahead (route GET /me/sessions).
 * The Build page reads them once and works out the day, the search and the calendar dots from the
 * list.
 */
export function useGetPlannableSessions() {
  return useQuery<PlannableSessionDto[], ApiError>({
    queryKey: agendaQueryKeys.plannable,
    queryFn: () => agendaApiService.listPlannableSessions(),
  });
}
