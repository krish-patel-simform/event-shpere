"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { PERSIST_MAX_AGE_MS } from "../../../core/pwa/query-persistence";
import { agendaApiService } from "../api/agenda-api.service";
import type { AgendaItemDto } from "../schemas/agenda.schemas";
import { agendaQueryKeys } from "./agenda-cache";

/** The signed-in user's whole agenda, across all events, in agenda order (route GET /me/agenda). */
export function useGetMyAgenda() {
  return useQuery<AgendaItemDto[], ApiError>({
    queryKey: agendaQueryKeys.mine,
    queryFn: () => agendaApiService.listAgenda(),
    // Kept on the device (see agendaPersistRule): not forgotten from memory before the stored copy
    // expires, or the next save would drop it from the store.
    gcTime: PERSIST_MAX_AGE_MS,
    // If this page is opened offline and the agenda was never stored on the device, the offline
    // message says so ("Your agenda isn't saved on this device yet") instead of the general text.
    meta: { offlineSubject: "agenda" },
  });
}
