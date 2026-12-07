"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto } from "../schemas/poll.schemas";
import { invalidatePolls, layPollOnDetail } from "./poll-cache";

/**
 * Takes this person's vote back, only while the poll is open. The answer is laid over the poll's
 * page at once (the answer box comes back), and every polls list reloads after.
 */
export function useRemoveVote(pollId: string) {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, void>({
    mutationFn: () => pollApiService.removeVote(pollId),
    onSuccess: (poll) => {
      layPollOnDetail(queryClient, poll);
      return invalidatePolls(queryClient);
    },
  });
}
