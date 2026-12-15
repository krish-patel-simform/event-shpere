"use client";

import { useState } from "react";
import { useGetSpeakerUpcomingSessions } from "../../hooks/useGetSpeakerUpcomingSessions";
import { SpeakerSessionsCard } from "./SpeakerSessionsCard";

/**
 * "Your upcoming sessions" with the request it shares with the banner (same hook, same query: one
 * call). It shows a skeleton until the answer arrives, so the "Live now" badge, which depends on
 * the clock, is never printed by the server.
 */
export function SpeakerSessionsBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetSpeakerUpcomingSessions();
  const [now] = useState(() => new Date().toISOString());

  return (
    <SpeakerSessionsCard
      sessions={data?.items ?? []}
      now={now}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
