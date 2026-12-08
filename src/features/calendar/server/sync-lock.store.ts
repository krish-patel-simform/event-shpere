import "server-only";
import { getRedis } from "../../../core/redis/redis";

// One sync (or remove) per person at a time. Without it, two quick clicks would both see "no
// Google event yet" and both create one: duplicates in the person's calendar.
// The lock expires on its own, so a crash can never lock a person out for good.
export const SYNC_LOCK_TTL_SECONDS = 60;

const keyOf = (userId: string) => `google:calendar:sync-lock:${userId}`;

export const syncLockStore = {
  /** True when this call got the lock (SET ... NX is atomic: only one caller can win). */
  async acquire(userId: string): Promise<boolean> {
    const result = await getRedis().set(
      keyOf(userId),
      "1",
      "EX",
      SYNC_LOCK_TTL_SECONDS,
      "NX",
    );
    return result === "OK";
  },

  async release(userId: string): Promise<void> {
    await getRedis().del(keyOf(userId));
  },
};

export type SyncLockStore = typeof syncLockStore;
