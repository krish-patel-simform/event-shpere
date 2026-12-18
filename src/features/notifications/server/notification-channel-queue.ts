import "server-only";
import { Queue } from "bullmq";
import { queueConnection } from "../../../core/redis/redis";
import type { NotificationJob } from "../schemas/notification-job.schema";

// What every channel's queue (in-app, push) has in common, so each channel's own file only says what
// is different: its name, how often a job is tried, and how its job ids start.

/** The most jobs one `addBulk` call carries: an event with thousands of attendees goes in pieces. */
const BULK_CHUNK = 500;

export type ChannelQueueConfig = {
  /** BullMQ queue name (it cannot contain ":"). */
  queueName: string;
  /** Where the queue is kept on `globalThis` (see below). */
  globalKey: string;
  /** How many times a job is tried. */
  attempts: number;
  /** The first retry waits this long, each next one twice as long. */
  backoffMs: number;
  /** A job's id is this + the notification id (a BullMQ id cannot contain ":"). */
  jobIdPrefix: string;
  /** The name BullMQ shows for each job. */
  jobName: string;
};

export function createChannelQueue(config: ChannelQueueConfig) {
  // Created on first use, not at import time, so builds and tests never connect to Redis. Kept on
  // globalThis so Next's dev hot-reload does not open a new connection each time.
  const globals = globalThis as unknown as Record<string, Queue | undefined>;

  function getQueue(): Queue {
    globals[config.globalKey] ??= new Queue(config.queueName, {
      connection: queueConnection,
      defaultJobOptions: {
        attempts: config.attempts, // a hiccup: try again, with a growing wait
        backoff: { type: "exponential", delay: config.backoffMs },
        // A delivered job is gone at once: nothing stays in Redis for a notification that worked.
        removeOnComplete: true,
        // What happens to a job that FAILS on its last attempt:
        //   1. the worker saves it in the dead letter queue (notification-dead-letter.queue.ts),
        //   2. and only then removes it from THIS queue.
        // The job is not deleted by Redis at the moment it fails, on purpose: if the worker died
        // between failing and parking, the failed job would be the only record. This age (1 day)
        // is only that safety net; a worker that did its job has already removed it.
        removeOnFail: { age: 24 * 60 * 60 },
      },
    });
    return globals[config.globalKey]!;
  }

  /** The id this channel's job of a notification has: the same notification is queued only once. */
  const jobId = (notificationId: string) =>
    `${config.jobIdPrefix}${notificationId}`;

  /**
   * Queues the delivery of these notifications on this channel. Each job holds ONLY the
   * notification id. One `addBulk` call per chunk, not one round trip per person. Call it after
   * the database commit, never inside the transaction, or the worker could look for a row that is
   * not visible yet.
   */
  async function enqueueMany(
    notificationIds: readonly string[],
  ): Promise<void> {
    const queue = getQueue();
    for (let start = 0; start < notificationIds.length; start += BULK_CHUNK) {
      const chunk = notificationIds.slice(start, start + BULK_CHUNK);
      await queue.addBulk(
        chunk.map((notificationId) => {
          const data: NotificationJob = { notificationId };
          return {
            name: config.jobName,
            data,
            opts: { jobId: jobId(notificationId) },
          };
        }),
      );
    }
  }

  /**
   * A manual retry by an admin (from the dead letter screen): the same job id as the first time and
   * ONE attempt. The id makes a double click harmless (a job with that id that is still queued is
   * kept, a second one is not added), and one attempt means a job that fails again goes straight
   * back to the dead letter queue for the admin to see, instead of waiting through every backoff.
   */
  async function enqueueRetry(notificationId: string): Promise<void> {
    const data: NotificationJob = { notificationId };
    const queue = getQueue();
    const id = jobId(notificationId);
    // The worker removes a failed job once it is parked, but if it died in between, the failed
    // job is still here (kept a day) and BullMQ would ignore a new job with the same id: the
    // retry would silently do nothing. A FAILED leftover is cleared first; a job that is waiting
    // or running is left alone (that is the double click).
    const leftover = await queue.getJob(id);
    if (leftover && (await leftover.isFailed())) await leftover.remove();
    await queue.add(config.jobName, data, { jobId: id, attempts: 1 });
  }

  return { getQueue, jobId, enqueueMany, enqueueRetry };
}
