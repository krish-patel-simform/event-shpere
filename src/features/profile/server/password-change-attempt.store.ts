import "server-only";
import { incrementWithExpiry } from "../../../core/redis/increment-with-expiry";
import { getRedis } from "../../../core/redis/redis";
import {
  PASSWORD_CHANGE_MAX_ATTEMPTS,
  PASSWORD_CHANGE_WINDOW_SECONDS,
} from "../constants";

// One counter per account. It holds no secret: only a number with an expiry.
const attemptsKey = (userId: string) => `rl:password-change:${userId}`;

export type PasswordChangeAttempt =
  { locked: false } | { locked: true; retryAfterSeconds: number };

/**
 * Redis access for the "current password" guess limit of the change-password form: somebody
 * with a stolen session cannot use it to guess the password.
 */
export const passwordChangeAttemptStore = {
  /**
   * Counts one attempt BEFORE the password is checked, in one atomic step, so a burst of parallel
   * guesses cannot all read "0 attempts" while argon2 is busy. The first attempt starts the
   * window and later ones do not move it, so hammering a locked account never extends the lock.
   *
   * Redis down: this throws and the change fails (fail closed), like the other auth limits.
   */
  async registerAttempt(userId: string): Promise<PasswordChangeAttempt> {
    const key = attemptsKey(userId);
    const attempts = await incrementWithExpiry(
      key,
      PASSWORD_CHANGE_WINDOW_SECONDS,
    );
    if (attempts <= PASSWORD_CHANGE_MAX_ATTEMPTS) return { locked: false };

    // TTL is -2 (key just expired) or -1 (no expiry): either way waiting 1 second is enough.
    const ttl = await getRedis().ttl(key);
    return { locked: true, retryAfterSeconds: Math.max(1, ttl) };
  },

  /** Forgets the attempts: called after a correct current password. */
  async clear(userId: string): Promise<void> {
    await getRedis().del(attemptsKey(userId));
  },
};

export type PasswordChangeAttemptStore = typeof passwordChangeAttemptStore;
