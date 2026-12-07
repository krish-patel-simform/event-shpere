"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import { invalidatePolls } from "./poll-cache";

/** Deletes a draft. The variable is the poll's id. An open or closed poll is refused (409). */
export function useDeletePoll() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (pollId) => pollApiService.remove(pollId),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
