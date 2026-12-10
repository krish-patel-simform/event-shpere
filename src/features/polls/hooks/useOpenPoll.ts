"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/** What opening a poll needs: which poll, and when it closes by itself (null = it does not). */
export type OpenPollVariables = {
  pollId: string;
  closedAt?: string | null;
};

/** Opens a draft to the room (one hook for every row), optionally with a time to close itself. */
export function useOpenPoll() {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, OpenPollVariables>({
    mutationFn: ({ pollId, closedAt }) => pollApiService.open(pollId, closedAt),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
