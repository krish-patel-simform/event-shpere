import "server-only";
import { z } from "zod";
import { getRedis } from "../../../core/redis/redis";

// What a Connect attempt remembers until Google sends the person back: whose attempt it is and
// the secrets that prove the callback belongs to it. Kept in Redis (not a cookie, not the
// browser), for a few minutes, and used once.
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;

const keyOf = (state: string) => `google:oauth:state:${state}`;

const storedAttemptSchema = z.object({
  userId: z.uuid(),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
});

export type ConnectAttempt = z.infer<typeof storedAttemptSchema>;

export const oauthStateStore = {
  /** Remembers an attempt under its random `state`. */
  async save(state: string, attempt: ConnectAttempt): Promise<void> {
    await getRedis().set(
      keyOf(state),
      JSON.stringify(attempt),
      "EX",
      OAUTH_STATE_TTL_SECONDS,
    );
  },

  /**
   * Returns the attempt and deletes it in one step (GETDEL), so a `state` can never be used
   * twice. Undefined when it never existed, expired, or was already used.
   */
  async consume(state: string): Promise<ConnectAttempt | undefined> {
    const raw = await getRedis().getdel(keyOf(state));
    if (!raw) return undefined;
    const parsed = storedAttemptSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  },
};

export type OauthStateStore = typeof oauthStateStore;
