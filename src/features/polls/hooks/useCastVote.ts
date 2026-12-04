"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto } from "../schemas/poll.schemas";
import { invalidatePolls, layPollOnDetail } from "./poll-cache";

/**
 * Votes in an open poll. The variable is the chosen option ids. The answer (the poll as it is now,
 * with this person's vote and the results they may see) is laid over the poll's page at once, so
 * the page shows the result without waiting for a reload; every polls list reloads after.
 */
export function useCastVote(pollId: string) {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, string[]>({
    mutationFn: (optionIds) => pollApiService.castVote(pollId, optionIds),
    onSuccess: (poll) => {
      layPollOnDetail(queryClient, poll);
      return invalidatePolls(queryClient);
    },
  });
}
