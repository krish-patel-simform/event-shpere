"use client";

import {
  useGetMySessions,
  type ListMySessionsRequest,
} from "@/src/features/sessions";

/** The speaker's next 5 sessions: scheduled and not over, soonest first (a running one first). */
export const SPEAKER_HOME_SESSIONS_QUERY: ListMySessionsRequest = {
  status: "scheduled",
  sort: "date",
  pageSize: 5,
};

/**
 * Gets the speaker's upcoming sessions with the sessions feature's own call (GET /api/me/speaker-sessions),
 * not a dashboard route: it already knows the speaker from the login and counts seats. The banner
 * and the "Your sessions" card both use this hook with the same query, so React Query sends ONE
 * request for the two.
 */
export function useGetSpeakerUpcomingSessions() {
  return useGetMySessions(SPEAKER_HOME_SESSIONS_QUERY);
}
