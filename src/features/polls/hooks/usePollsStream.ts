"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { pollListResponseSchema, type PollDto } from "../schemas/poll.schemas";
import { layPollOnDetail, pollQueryKeys } from "./poll-cache";

/** The polls in one stream message, or null when the text is not JSON or not a list of polls. */
function parsePollsMessage(text: string): PollDto[] | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null; // not JSON at all: ignore it instead of throwing inside the listener
  }
  const parsed = pollListResponseSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Keeps the polls of one session live. Opens ONE EventSource for the page (the browser sends the
 * cookie by itself, same origin) and puts every message into the polls list cache, and over each
 * poll's own page entry when that is loaded, so everything reading those updates without a
 * refetch. The browser reconnects by itself when the server
 * ends the stream (about every 55 s). Call it once per page, not once per component.
 */
export function usePollsStream(sessionId: string, enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource(`/api/sessions/${sessionId}/polls/stream`);

    source.addEventListener("polls", (event) => {
      // Zod on every message, like every API answer. A message that is not JSON or does not fit
      // is ignored: the list in the cache stays as it was and the next message fixes it.
      const polls = parsePollsMessage((event as MessageEvent<string>).data);
      if (!polls) return;
      queryClient.setQueryData(pollQueryKeys.list(sessionId), polls);
      // A poll's own page (with its event and session) is kept live by the same message.
      for (const poll of polls) layPollOnDetail(queryClient, poll);
    });

    return () => source.close(); // when the page closes or the session changes
  }, [sessionId, enabled, queryClient]);
}
