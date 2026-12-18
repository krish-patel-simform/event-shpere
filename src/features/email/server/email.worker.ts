import "server-only";
import { Worker, type Job } from "bullmq";
import { reportFailure } from "../../../core/http/report-failure";
import { queueConnection } from "../../../core/redis/redis";
import {
  EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS,
  EMAIL_RETRY_JOB_ID_PREFIX,
} from "../constants";
import {
  accountSetupJobSchema,
  cmsAccessJobSchema,
  notificationEmailJobSchema,
  organizerRejectedJobSchema,
} from "../schemas/email-jobs.schemas";
import { accountSetupEmail } from "../templates/account-setup.template";
import { cmsAccessEmail } from "../templates/cms-access.template";
import { organizerRejectedEmail } from "../templates/organizer-rejected.template";
import {
  cleanEmailDeadLetters,
  hasNoAttemptsLeft,
  moveToEmailDeadLetter,
} from "./email-dead-letter.queue";
import { EMAIL_QUEUE_NAME } from "./email.queue";
import { sendEmail } from "./email.service";

/**
 * The key Resend uses to ignore a second send of the same email: the job's name and id. A manual
 * retry of a dead letter is a NEW job (id "retry-<original id>"), so the prefix is taken off:
 * the retry then has the SAME key as the first attempt, and if that first send actually went out
 * (and only our call timed out) Resend skips the retry instead of delivering the email twice.
 * Resend remembers a key for a limited time (about a day); a retry after that sends again, which
 * is what a retry is for.
 */
function idempotencyKeyOf(job: Job): string {
  const id = String(job.id ?? "");
  const originalId = id.startsWith(EMAIL_RETRY_JOB_ID_PREFIX)
    ? id.slice(EMAIL_RETRY_JOB_ID_PREFIX.length)
    : id;
  return `${job.name}/${originalId}`;
}

/**
 * What the email worker needs from other features. The email feature does not import the
 * notifications feature (which already imports this one to queue its emails): the worker script
 * passes the notifications' own processor in, so the two never depend on each other.
 */
export type EmailJobHandlers = {
  /** Sends the email of one notification: reads it from Postgres by id, renders it, sends it. */
  notificationEmail?: (notificationId: string) => Promise<void>;
};

/** Turns one queued job into one sent email. Throwing makes BullMQ retry it. */
export async function processEmailJob(
  job: Job,
  handlers: EmailJobHandlers = {},
): Promise<void> {
  switch (job.name) {
    case "notification-email": {
      // The job holds only the notification id; everything else is read at send time.
      const { notificationId } = notificationEmailJobSchema.parse(job.data);
      if (!handlers.notificationEmail) {
        throw new Error("No handler is set for notification emails");
      }
      await handlers.notificationEmail(notificationId);
      return;
    }
    case "account-setup": {
      const { to, ...data } = accountSetupJobSchema.parse(job.data);
      await sendEmail(
        { to, ...accountSetupEmail(data) },
        { idempotencyKey: idempotencyKeyOf(job) },
      );
      return;
    }
    case "cms-access": {
      const { to, ...data } = cmsAccessJobSchema.parse(job.data);
      await sendEmail(
        { to, ...cmsAccessEmail(data) },
        { idempotencyKey: idempotencyKeyOf(job) },
      );
      return;
    }
    case "organizer-rejected": {
      const { to, ...data } = organizerRejectedJobSchema.parse(job.data);
      await sendEmail(
        { to, ...organizerRejectedEmail(data) },
        { idempotencyKey: idempotencyKeyOf(job) },
      );
      return;
    }
    default:
      throw new Error(`Unknown email job: ${job.name}`);
  }
}

export function startEmailWorker(handlers: EmailJobHandlers = {}): Worker {
  const worker = new Worker(
    EMAIL_QUEUE_NAME,
    (job) => processEmailJob(job, handlers),
    {
      connection: queueConnection,
      concurrency: 5,
    },
  );

  // A lost or slow Redis connection (BullMQ retries it by itself): one short line, not a stack trace.
  worker.on("error", (error) =>
    console.error(`[email] redis connection error: ${error.message}`),
  );
  // Never log job.data: it can contain a one-time setup link.
  worker.on("completed", (job) =>
    console.log(`[email] sent ${job.name} (${job.id})`),
  );
  worker.on("failed", (job, error) => {
    if (job && hasNoAttemptsLeft(job)) {
      // Failed for good: park it in the dead letter queue for an admin, and report it.
      reportFailure(
        `[email] ${job.name} (${job.id}) failed for good, moving it to the dead letter queue:`,
        error,
      );
      moveToEmailDeadLetter(job, error).catch((moveError: unknown) =>
        reportFailure(
          `[email] ${job.name} (${job.id}) could not be moved to the dead letter queue:`,
          moveError,
        ),
      );
      return;
    }
    console.error(
      `[email] ${job?.name} (${job?.id}) failed, attempt ${job?.attemptsMade}:`,
      error.message,
    );
  });
  return worker;
}

/**
 * Starts the regular cleanup of old dead letters (they hold one-time links, so they must not
 * stay in Redis forever). Runs once now and then every hour. Returns the function that stops it.
 */
export function startEmailDeadLetterCleanup(): () => void {
  const run = () =>
    cleanEmailDeadLetters().catch((error: unknown) =>
      reportFailure("[email] dead letter cleanup failed:", error),
    );
  void run();
  const timer = setInterval(run, EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS);
  return () => clearInterval(timer);
}
