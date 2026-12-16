import "server-only";
import { reportFailure } from "../../../core/http/report-failure";
import {
  emailDeadLetterEnvelopeSchema,
  type EmailDeadLetterEnvelope,
} from "../schemas/email-dead-letter.schemas";
import {
  cleanEmailDeadLetters,
  getEmailDeadLetterQueue,
} from "./email-dead-letter.queue";
import { enqueueEmailRetry } from "./email.queue";

/** One entry of the dead letter queue: its id there, and the envelope the worker stored. */
export type EmailDeadLetterRecord = {
  id: string;
  envelope: EmailDeadLetterEnvelope;
};

function toRecord(job: {
  id?: string;
  data: unknown;
}): EmailDeadLetterRecord | undefined {
  const parsed = emailDeadLetterEnvelopeSchema.safeParse(job.data);
  if (!job.id || !parsed.success) {
    // Only the id: the data can hold a one-time link.
    reportFailure(
      `[email] dead letter ${job.id} has an unreadable envelope, skipped:`,
      parsed.success ? new Error("missing id") : parsed.error,
    );
    return undefined;
  }
  return { id: job.id, envelope: parsed.data };
}

/**
 * The only code that talks to the dead letter queue (and, for the retry, to the email queue).
 * Every job in the dead letter queue is a dead letter that nobody processes, so it stays in the
 * "waiting" state until it is removed.
 */
export const emailDeadLetterRepository = {
  /** One page, newest first, and how many there are in all. */
  async findPage(
    page: number,
    pageSize: number,
  ): Promise<{ records: EmailDeadLetterRecord[]; total: number }> {
    const queue = getEmailDeadLetterQueue();
    const start = (page - 1) * pageSize;
    const [jobs, total] = await Promise.all([
      queue.getJobs(["waiting"], start, start + pageSize - 1, false),
      queue.getWaitingCount(),
    ]);
    return {
      records: jobs.flatMap((job) => toRecord(job) ?? []),
      total,
    };
  },

  async findById(id: string): Promise<EmailDeadLetterRecord | undefined> {
    const job = await getEmailDeadLetterQueue().getJob(id);
    return job ? toRecord(job) : undefined;
  },

  /** Takes the entry out of the dead letter queue (discard, or after the retry was queued). */
  async remove(id: string): Promise<void> {
    await (await getEmailDeadLetterQueue().getJob(id))?.remove();
  },

  /** Removes the dead letters older than the retention. Returns how many it removed. */
  async removeExpired(): Promise<number> {
    return (await cleanEmailDeadLetters()).length;
  },

  /** Queues the email again in the email queue: one attempt, id "retry-<original id>". */
  async enqueueRetry(record: EmailDeadLetterRecord): Promise<void> {
    const { original } = record.envelope;
    await enqueueEmailRetry(original.name, original.data, original.jobId);
  },
};

export type EmailDeadLetterRepository = typeof emailDeadLetterRepository;
