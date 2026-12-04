"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { PollDto, UpdatePollRequest } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/**
 * Edits a poll. One hook serves every poll of the list, so the variable carries the poll's id with
 * the changes: a draft takes any field, an open poll only `showResults`.
 */
export function useUpdatePoll() {
  const queryClient = useQueryClient();
  return useMutation<
    PollDto,
    ApiError,
    { pollId: string; body: UpdatePollRequest }
  >({
    mutationFn: ({ pollId, body }) => pollApiService.update(pollId, body),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
