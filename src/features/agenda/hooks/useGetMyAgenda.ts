"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { agendaApiService } from "../api/agenda-api.service";
import type { AgendaItemDto } from "../schemas/agenda.schemas";
import { agendaQueryKeys } from "./agenda-cache";

/** The signed-in user's whole agenda, across all events, in agenda order (route GET /me/agenda). */
export function useGetMyAgenda() {
  return useQuery<AgendaItemDto[], ApiError>({
    queryKey: agendaQueryKeys.mine,
    queryFn: () => agendaApiService.listAgenda(),
  });
}
