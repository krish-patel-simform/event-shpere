import "server-only";
import { UnrecoverableError } from "bullmq";
import type { DeadLetterErrorCode } from "../schemas/notification-job.schema";

// What the push worker throws when a notification could not be delivered to ANY device. Each error
// names its dead letter code itself (`deadLetterCode`, read by errorCodeOf), and its message IS the
// code: nothing from the push service (an address, a reply) is ever put in it.

/** The push may work on a later try (429, 5xx, no connection): BullMQ retries the job. */
export class PushRetryableError extends Error {
  readonly retryable = true;

  constructor(readonly deadLetterCode: DeadLetterErrorCode) {
    super(deadLetterCode);
    this.name = "PushRetryableError";
  }
}

/**
 * A retry would only repeat the failure (bad VAPID key, no VAPID settings, a message the push
 * service refuses). An UnrecoverableError, so BullMQ ends the job at once instead of spending its
 * other attempts; `retryable: false` is how hasNoAttemptsLeft sees that the next step is the dead
 * letter queue.
 */
export class PushFatalError extends UnrecoverableError {
  readonly retryable = false;

  constructor(readonly deadLetterCode: DeadLetterErrorCode) {
    super(deadLetterCode);
  }
}
