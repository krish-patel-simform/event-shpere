"use client";

import { useQuery } from "@tanstack/react-query";
import {
  emailDeadLetterApiService,
  type ListEmailDeadLettersParams,
} from "../api/email-dead-letter-api.service";

/**
 * One place for the keys: retrying or discarding invalidates `lists`, which refreshes every page
 * of the list (a failed email may have left it).
 */
export const emailDeadLetterQueryKeys = {
  all: ["email-dead-letters"] as const,
  lists: ["email-dead-letters", "list"] as const,
  list: (params: ListEmailDeadLettersParams) =>
    ["email-dead-letters", "list", params] as const,
  detail: (jobId: string) => ["email-dead-letters", "detail", jobId] as const,
};

/**
 * Gets one page of failed emails for the admin. A new page is a new query: it is `isPending`
 * until its own rows arrive, so the page shows the skeleton and never the rows of the previous
 * page (no `placeholderData` on purpose).
 */
export function useGetEmailDeadLetterList(params: ListEmailDeadLettersParams) {
  return useQuery({
    queryKey: emailDeadLetterQueryKeys.list(params),
    queryFn: () => emailDeadLetterApiService.list(params),
  });
}
