"use client";

import { useState } from "react";
import { useMe } from "@/src/features/auth";
import { useGetSpeakerUpcomingSessions } from "../../hooks/useGetSpeakerUpcomingSessions";
import { SpeakerHero } from "./SpeakerHero";

/**
 * The banner with its own data: the first of the speaker's upcoming sessions. It shares that
 * request with "Your sessions" (same hook, same query), and the signed-in user was loaded by the
 * dashboard shell already, so the greeting needs no request of its own.
 */
export function SpeakerHeroBlock() {
  const sessions = useGetSpeakerUpcomingSessions();
  const me = useMe({ refetchOnMount: false });
  // "Now" is taken once. The block shows a skeleton until the sessions arrive, so the server and
  // the browser never print two different times.
  const [now] = useState(() => new Date().toISOString());

  return (
    <SpeakerHero
      firstName={me.data?.firstName ?? null}
      session={sessions.data?.items[0] ?? null}
      now={now}
      isLoading={sessions.isPending}
      error={sessions.isError ? sessions.error.message : null}
      onRetry={() => void sessions.refetch()}
    />
  );
}
