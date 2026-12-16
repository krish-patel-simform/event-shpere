import { Queue, type Job } from "bullmq";
import { EMAIL_DEAD_LETTER_RETENTION_MS } from "../../constants";
import {
  accountSetupData,
  CREATED_AT,
  FAILED_AT,
} from "../../__fixtures__/email-dead-letter";
import {
  cleanEmailDeadLetters,
  deadLetterJobId,
  EMAIL_DEAD_LETTER_QUEUE_NAME,
  getEmailDeadLetterQueue,
  hasNoAttemptsLeft,
  moveToEmailDeadLetter,
} from "../email-dead-letter.queue";

// No Redis: Queue is replaced, so these tests only check how the dead letter queue is set up
// and what is put in it.
const mockAdd = jest.fn();
const mockGetJob = jest.fn();
const mockClean = jest.fn();
jest.mock("bullmq", () => ({
  Queue: jest.fn().mockImplementation(() => ({
    add: mockAdd,
    getJob: mockGetJob,
    clean: mockClean,
  })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));

// A BullMQ job as it is when the worker's "failed" event fires.
function failedJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "42",
    name: "account-setup",
    data: accountSetupData,
    timestamp: CREATED_AT,
    finishedOn: FAILED_AT,
    attemptsMade: 3,
    opts: { attempts: 3 },
    remove: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}
const asJob = (job: ReturnType<typeof failedJob>) => job as unknown as Job;

beforeEach(() => {
  jest.clearAllMocks();
  mockAdd.mockResolvedValue(undefined);
  mockGetJob.mockResolvedValue(undefined);
  // The queue is cached on globalThis between calls; start each test without one.
  delete (globalThis as { emailDeadLetterQueue?: unknown })
    .emailDeadLetterQueue;
});

describe("getEmailDeadLetterQueue", () => {
  it("does not connect to Redis until the queue is first used", () => {
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates a queue named 'email-dead-letter' once and reuses it", () => {
    const first = getEmailDeadLetterQueue();
    const second = getEmailDeadLetterQueue();

    expect(first).toBe(second);
    expect(Queue).toHaveBeenCalledTimes(1);
    expect(Queue).toHaveBeenCalledWith(
      EMAIL_DEAD_LETTER_QUEUE_NAME,
      expect.objectContaining({ connection: { url: "redis://test" } }),
    );
    expect(EMAIL_DEAD_LETTER_QUEUE_NAME).toBe("email-dead-letter");
  });
});

describe("hasNoAttemptsLeft", () => {
  it("is true on the last attempt", () => {
    expect(hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 3 })))).toBe(true);
  });

  it("is false while attempts are left: BullMQ will retry it with backoff", () => {
    expect(hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 1 })))).toBe(
      false,
    );
    expect(hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 2 })))).toBe(
      false,
    );
  });

  it("is true after the single attempt of a manual retry", () => {
    expect(
      hasNoAttemptsLeft(
        asJob(
          failedJob({ id: "retry-42", attemptsMade: 1, opts: { attempts: 1 } }),
        ),
      ),
    ).toBe(true);
  });

  it("counts a job without an attempts option as one attempt", () => {
    expect(
      hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 1, opts: {} }))),
    ).toBe(true);
  });
});

describe("moveToEmailDeadLetter: an email that failed all its attempts", () => {
  it("stores the original job in an envelope, under a stable 'dead-<id>' id", async () => {
    await moveToEmailDeadLetter(asJob(failedJob()), new Error("Resend failed"));

    expect(mockAdd).toHaveBeenCalledWith(
      "account-setup",
      {
        original: {
          name: "account-setup",
          data: accountSetupData,
          jobId: "42",
          createdAt: CREATED_AT,
        },
        failure: { reason: "Resend failed", attempts: 3, failedAt: FAILED_AT },
      },
      { jobId: "dead-42" },
    );
    expect(deadLetterJobId("42")).toBe("dead-42");
  });

  it("removes the failed job from the email queue, but only after the dead letter is stored", async () => {
    const job = failedJob();

    await moveToEmailDeadLetter(asJob(job), new Error("boom"));

    expect(job.remove).toHaveBeenCalledTimes(1);
    expect(mockAdd.mock.invocationCallOrder[0]).toBeLessThan(
      job.remove.mock.invocationCallOrder[0],
    );
  });

  it("keeps the failed job in the email queue when storing the dead letter fails: nothing is lost", async () => {
    mockAdd.mockRejectedValueOnce(new Error("Redis down"));
    const job = failedJob();

    await expect(
      moveToEmailDeadLetter(asJob(job), new Error("boom")),
    ).rejects.toThrow("Redis down");
    expect(job.remove).not.toHaveBeenCalled();
  });

  it("cuts a very long failure reason to 300 characters", async () => {
    await moveToEmailDeadLetter(
      asJob(failedJob()),
      new Error("x".repeat(1000)),
    );

    const [, envelope] = mockAdd.mock.calls[0];
    expect(envelope.failure.reason).toHaveLength(300);
  });

  it("replaces a leftover entry with the same id instead of being ignored by BullMQ", async () => {
    const leftover = { remove: jest.fn().mockResolvedValue(undefined) };
    mockGetJob.mockResolvedValueOnce(leftover);

    await moveToEmailDeadLetter(asJob(failedJob()), new Error("boom"));

    expect(mockGetJob).toHaveBeenCalledWith("dead-42");
    expect(leftover.remove).toHaveBeenCalledTimes(1);
    expect(leftover.remove.mock.invocationCallOrder[0]).toBeLessThan(
      mockAdd.mock.invocationCallOrder[0],
    );
  });
});

describe("moveToEmailDeadLetter: a manual retry that failed again", () => {
  const retryJob = () =>
    failedJob({ id: "retry-42", attemptsMade: 1, opts: { attempts: 1 } });

  it("goes back under the ORIGINAL id, so the admin can retry it again", async () => {
    await moveToEmailDeadLetter(asJob(retryJob()), new Error("still failing"));

    const [name, envelope, options] = mockAdd.mock.calls[0];
    expect(name).toBe("account-setup");
    expect(options).toEqual({ jobId: "dead-42" });
    expect(envelope.original.jobId).toBe("42");
  });

  it("counts the automatic attempts too: 3 + the retry = 4", async () => {
    await moveToEmailDeadLetter(asJob(retryJob()), new Error("still failing"));

    expect(mockAdd.mock.calls[0][1].failure.attempts).toBe(4);
  });

  it("removes the failed retry job from the email queue", async () => {
    const job = retryJob();

    await moveToEmailDeadLetter(asJob(job), new Error("still failing"));

    expect(job.remove).toHaveBeenCalledTimes(1);
  });
});

describe("cleanEmailDeadLetters", () => {
  it("removes waiting dead letters older than the retention", async () => {
    mockClean.mockResolvedValueOnce(["dead-1", "dead-2"]);

    expect(await cleanEmailDeadLetters()).toEqual(["dead-1", "dead-2"]);
    expect(mockClean).toHaveBeenCalledWith(
      EMAIL_DEAD_LETTER_RETENTION_MS,
      1000,
      "wait",
    );
  });
});
