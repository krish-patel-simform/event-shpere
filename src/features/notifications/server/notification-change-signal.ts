import "server-only";
import { incrementWithExpiry } from "../../../core/redis/increment-with-expiry";
import { getRedis } from "../../../core/redis/redis";
import { CHANGE_COUNTER_TTL_SECONDS } from "../constants";

// "Did this person get anything new?" for the live stream, answered without touching Postgres.
// The in-app worker bumps one small counter per person in Redis; a stream reads it every second
// and only when it moved does it read the new rows. The counter says THAT something changed, never
// what: the content is only ever in Postgres.

const keyOf = (userId: string) => `notifications:version:user:${userId}`;

export const notificationChangeSignal = {
  /**
   * Rings the doorbell for one person. THROWS when Redis cannot be reached: the in-app worker
   * must see the failure so the job is retried and, after the last attempt, parked in the dead
   * letter queue. (A counter that silently failed to move would hide the notification until the
   * stream's safety refresh.)
   */
  async bump(userId: string): Promise<void> {
    await incrementWithExpiry(keyOf(userId), CHANGE_COUNTER_TTL_SECONDS);
  },

  /**
   * The counter as a string ("-" when it does not exist yet). A stream compares it with the last
   * value it saw. Null = Redis could not answer: the caller must then read Postgres itself, never
   * assume "nothing changed".
   */
  async read(userId: string): Promise<string | null> {
    try {
      return (await getRedis().get(keyOf(userId))) ?? "-";
    } catch {
      // Already logged by the shared Redis client; logging here would repeat every second.
      return null;
    }
  },
};

export type NotificationChangeSignal = typeof notificationChangeSignal;
