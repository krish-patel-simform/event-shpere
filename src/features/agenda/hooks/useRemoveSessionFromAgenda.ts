"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { agendaApiService } from "../api/agenda-api.service";
import { invalidateAgenda } from "./agenda-cache";

/** Takes a session out of the agenda (route DELETE /me/agenda/[sessionId]). */
export function useRemoveSessionFromAgenda() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (sessionId) => agendaApiService.removeFromAgenda(sessionId),
    onSettled: () => invalidateAgenda(queryClient),
  });
}
