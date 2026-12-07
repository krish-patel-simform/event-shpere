import "server-only";
import { reportFailure } from "../../../core/http/report-failure";
import { incrementWithExpiry } from "../../../core/redis/increment-with-expiry";
import { getRedis } from "../../../core/redis/redis";

// "Did anything change?" for the live poll stream, answered without touching Postgres.
// Every write bumps a small counter in Redis; a stream reads the counters, and only when they
// differ from the last time does it run the full (expensive) list query.
//
// Two kinds of counter, because a poll's own counter cannot tell a stream about a poll it does
// not know yet:
// - per poll: that poll's content or state changed (a vote, an edit, open, close);
// - per session: the SET of polls an attendee sees changed (created, opened, deleted).
//
// The counters only say THAT something changed, never what: every person's DTO is different (own
// vote, results visibility), so each stream re-reads its own list when the signal moves.

/** A counter lives this long after its first bump; a lost or expired one just causes one reload. */
const KEY_TTL_SECONDS = 6 * 60 * 60; // TTL is 6  hours

const pollKey = (pollId: string) => `polls:version:poll:${pollId}`;
const sessionKey = (sessionId: string) => `polls:version:session:${sessionId}`;

/** Never throws: a vote or an edit must not fail because a counter could not be bumped. */
async function bump(key: string): Promise<void> {
  try {
    await incrementWithExpiry(key, KEY_TTL_SECONDS);
  } catch (error) {
    reportFailure("[polls] change counter failed:", error);
  }
}

export const pollChangeSignal = {
  /** One poll's content or state changed: a vote, a taken-back vote, an edit, open or close. */
  bumpPoll: (pollId: string): Promise<void> => bump(pollKey(pollId)),

  /** Which polls the session shows changed: a poll was created, opened or deleted. */
  bumpSession: (sessionId: string): Promise<void> =>
    bump(sessionKey(sessionId)),

  /**
   * One string that changes when any of the session's counters or the given polls' counters move
   * (one MGET: a single round trip). A counter that does not exist reads as "-".
   * Null = Redis could not answer: the caller must then read the list itself, never assume
   * "nothing changed".
   */
  async read(sessionId: string, pollIds: string[]): Promise<string | null> {
    try {
      const values = await getRedis().mget(
        sessionKey(sessionId),
        ...pollIds.map(pollKey),
      );
      return values.map((value) => value ?? "-").join(",");
    } catch {
      // Already logged by the shared Redis client; logging here would repeat every second.
      return null;
    }
  },
};

export type PollChangeSignal = typeof pollChangeSignal;
