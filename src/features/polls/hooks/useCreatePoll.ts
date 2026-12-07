"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { pollApiService } from "../api/poll-api.service";
import type { CreatePollRequest, PollDto } from "../schemas/poll.schemas";
import { invalidatePolls } from "./poll-cache";

/** Adds a draft poll to a session. The variable is the poll's request body. */
export function useCreatePoll(sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation<PollDto, ApiError, CreatePollRequest>({
    mutationFn: (body) => pollApiService.create(sessionId, body),
    onSuccess: () => invalidatePolls(queryClient),
  });
}
