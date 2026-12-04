"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/** Opens a draft to the room. The variable is the poll's id (one hook for every row). */
export function useOpenPoll() {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, string>({
    mutationFn: (pollId) => pollApiService.open(pollId),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
