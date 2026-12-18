import "server-only";
import { reportFailure } from "../../../core/http/report-failure";
import type { DeadLetterChannel } from "../constants";
import {
  deadLetterEnvelopeSchema,
  type DeadLetterEnvelope,
} from "../schemas/notification-job.schema";
import {
  deadLetterJobId,
  getNotificationDeadLetterQueue,
} from "./notification-dead-letter.queue";
import { enqueueInAppRetry } from "./notification-in-app.queue";
import { enqueuePushRetry } from "./notification-push.queue";

const CHANNELS: readonly DeadLetterChannel[] = ["in_app", "push"];

/**
 * One entry of a dead letter queue. `channel` is the queue it was read from (one of the two that
 * exist), which the stored envelope's own `channel` field agrees with.
 */
export type NotificationDeadLetterRecord = Omit<
  DeadLetterEnvelope,
  "channel"
> & { channel: DeadLetterChannel };

/** How each channel's delivery is queued again. */
const RETRY: Record<
  DeadLetterChannel,
  (notificationId: string) => Promise<void>
> = {
  in_app: enqueueInAppRetry,
  push: enqueuePushRetry,
};

/** Reads one stored entry; an unreadable one is reported (id only) and skipped. */
function toEnvelope(job: {
  id?: string;
  data: unknown;
}): DeadLetterEnvelope | undefined {
  const parsed = deadLetterEnvelopeSchema.safeParse(job.data);
  if (!parsed.success) {
    // Only the id: nothing from the data goes to a log.
    reportFailure(
      `[notifications] dead letter ${job.id} has an unreadable envelope, skipped:`,
      parsed.error,
    );
    return undefined;
  }
  return parsed.data;
}

/**
 * The only code that talks to the notification dead letter queues (and, for a retry, to the
 * channel queues). A dead letter has no worker, so it stays "waiting" until it is removed.
 */
export const notificationDeadLetterRepository = {
  /**
   * One page, newest first, and how many there are in all. With a channel it reads that one queue;
   * without, it reads the first `page * pageSize` of each queue, merges them by time and cuts the
   * page (dead letters are few and the cleanup removes them after 7 days, so this stays small).
   */
  async findPage(
    page: number,
    pageSize: number,
    channel?: DeadLetterChannel,
  ): Promise<{ records: NotificationDeadLetterRecord[]; total: number }> {
    const channels = channel ? [channel] : CHANNELS;
    const end = page * pageSize - 1;
    const perQueue = await Promise.all(
      channels.map(async (name) => {
        const queue = getNotificationDeadLetterQueue(name);
        const [jobs, total] = await Promise.all([
          queue.getJobs(["waiting"], 0, end, false),
          queue.getWaitingCount(),
        ]);
        const records = jobs.flatMap((job) => {
          const envelope = toEnvelope(job);
          return envelope ? [{ ...envelope, channel: name }] : [];
        });
        return { records, total };
      }),
    );
    const records = perQueue
      .flatMap((queue) => queue.records)
      .sort((a, b) => b.failedAt - a.failedAt)
      .slice((page - 1) * pageSize, page * pageSize);
    return {
      records,
      total: perQueue.reduce((sum, { total }) => sum + total, 0),
    };
  },

  async findOne(
    channel: DeadLetterChannel,
    notificationId: string,
  ): Promise<NotificationDeadLetterRecord | undefined> {
    const job = await getNotificationDeadLetterQueue(channel).getJob(
      deadLetterJobId(notificationId),
    );
    const envelope = job ? toEnvelope(job) : undefined;
    return envelope ? { ...envelope, channel } : undefined;
  },

  /** Takes the entry out of the dead letter queue (discard, or after the retry was queued). */
  async remove(
    channel: DeadLetterChannel,
    notificationId: string,
  ): Promise<void> {
    await (
      await getNotificationDeadLetterQueue(channel).getJob(
        deadLetterJobId(notificationId),
      )
    )?.remove();
  },

  /** Queues the delivery again in the channel's own queue: same job id, one attempt. */
  async enqueueRetry(
    channel: DeadLetterChannel,
    notificationId: string,
  ): Promise<void> {
    await RETRY[channel](notificationId);
  },
};

export type NotificationDeadLetterRepository =
  typeof notificationDeadLetterRepository;
