"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { agendaApiService } from "../api/agenda-api.service";
import type { AgendaItemDto } from "../schemas/agenda.schemas";
import { invalidateAgenda } from "./agenda-cache";

/** Puts a session in the agenda (route POST /me/agenda). Adding twice is fine. */
export function useAddSessionToAgenda() {
  const queryClient = useQueryClient();
  return useMutation<AgendaItemDto, ApiError, string>({
    mutationFn: (sessionId) => agendaApiService.addToAgenda(sessionId),
    // A 404 or 409 means the session changed (cancelled, over): read the lists again.
    onSettled: () => invalidateAgenda(queryClient),
  });
}
