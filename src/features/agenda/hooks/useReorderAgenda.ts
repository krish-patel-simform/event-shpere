"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { agendaApiService } from "../api/agenda-api.service";
import type { AgendaItemDto } from "../schemas/agenda.schemas";
import { reorderItems } from "../utils/agenda-mapping";
import { agendaQueryKeys, invalidateAgenda } from "./agenda-cache";

/**
 * Ranks one clash group (route PUT /me/agenda/order): the ids of the whole group, first choice
 * first. The screen changes at once and goes back if the server refuses.
 */
export function useReorderAgenda() {
  const queryClient = useQueryClient();
  return useMutation<
    AgendaItemDto[],
    ApiError,
    string[],
    { previous: AgendaItemDto[] | undefined }
  >({
    mutationFn: (sessionIds) => agendaApiService.reorderAgenda(sessionIds),
    onMutate: async (sessionIds) => {
      // An answer still on its way would overwrite the optimistic order.
      await queryClient.cancelQueries({ queryKey: agendaQueryKeys.mine });
      const previous = queryClient.getQueryData<AgendaItemDto[]>(
        agendaQueryKeys.mine,
      );
      if (previous) {
        queryClient.setQueryData(
          agendaQueryKeys.mine,
          reorderItems(previous, sessionIds),
        );
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) {
        queryClient.setQueryData(agendaQueryKeys.mine, context.previous);
      }
    },
    onSettled: () => invalidateAgenda(queryClient),
  });
}
