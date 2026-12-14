"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollClosing, PollDto } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/** What opening a poll needs: which poll, and how it closes by itself (null = it does not). */
export type OpenPollVariables = {
  pollId: string;
  closing?: PollClosing | null;
};

/** Opens a draft to the room (one hook for every row), optionally with a time to close itself. */
export function useOpenPoll() {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, OpenPollVariables>({
    mutationFn: ({ pollId, closing }) => pollApiService.open(pollId, closing),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
