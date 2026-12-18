import "server-only";
import { getRedis } from "../../../core/redis/redis";
import { NOTIFICATION_SWEEP_FLAG_TTL_SECONDS } from "../constants";

/** Which channel's sweep a flag belongs to: a notification is swept once PER channel. */
export type SweepChannel = "push" | "email";

const flagKey = (channel: SweepChannel, notificationId: string) =>
  `notification-sweep:${channel}:${notificationId}`;

/**
 * Redis access for the sweeper's "already swept once" flags. A flag holds no content: only that
 * this notification was re-queued on this channel, and it deletes itself after a day.
 */
export const notificationSweepStore = {
  /**
   * Marks these notifications as swept and answers WHICH of them were not marked before, in the
   * same order. SET ... NX writes only when the flag is absent, in one step, so two sweepers
   * running at the same moment never both get the same id. One round trip for the whole batch.
   * If Redis is down the command throws (the sweeper then queues nothing).
   */
  async claim(
    channel: SweepChannel,
    notificationIds: readonly string[],
  ): Promise<string[]> {
    if (notificationIds.length === 0) return [];
    const pipeline = getRedis().pipeline();
    for (const id of notificationIds) {
      pipeline.set(
        flagKey(channel, id),
        "1",
        "EX",
        NOTIFICATION_SWEEP_FLAG_TTL_SECONDS,
        "NX",
      );
    }
    const results = (await pipeline.exec()) ?? [];
    return notificationIds.filter((_, index) => {
      const [error, reply] = results[index] ?? [null, null];
      if (error) throw error;
      return reply === "OK";
    });
  },

  /**
   * Takes the flags back, for ids whose re-queue failed: they must be tried again next run, not
   * skipped for a day.
   */
  async release(
    channel: SweepChannel,
    notificationIds: readonly string[],
  ): Promise<void> {
    if (notificationIds.length === 0) return;
    await getRedis().del(...notificationIds.map((id) => flagKey(channel, id)));
  },
};

export type NotificationSweepStore = typeof notificationSweepStore;
