"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/** Closes an open poll (final: voting stops). The variable is the poll's id. */
export function useClosePoll() {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, string>({
    mutationFn: (pollId) => pollApiService.close(pollId),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
