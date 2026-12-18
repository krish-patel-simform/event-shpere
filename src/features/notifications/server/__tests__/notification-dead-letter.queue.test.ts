import { Queue, type Job } from "bullmq";
import { reportFailure } from "../../../../core/http/report-failure";
import {
  NOTIFICATION_DEAD_LETTER_QUEUE_NAMES,
  NOTIFICATION_DEAD_LETTER_RETENTION_MS,
} from "../../constants";
import { deadLetterEnvelopeSchema } from "../../schemas/notification-job.schema";
import {
  cleanNotificationDeadLetters,
  deadLetterJobId,
  getNotificationDeadLetterQueue,
  hasNoAttemptsLeft,
  moveToNotificationDeadLetter,
} from "../notification-dead-letter.queue";

// No Redis: Queue is replaced, so these tests only check how the dead letter queue is set up and
// what is put in it.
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
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const FAILED_AT = 1_765_000_000_000;

// A BullMQ job as it is when the worker's "failed" event fires.
function failedJob(overrides: Record<string, unknown> = {}) {
  return {
    id: `in-app-${ID}`,
    name: "deliver",
    data: { notificationId: ID },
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
  // The queues are cached on globalThis between calls; start each test without any.
  delete (globalThis as { notificationDeadLetterQueues?: unknown })
    .notificationDeadLetterQueues;
});

describe("getNotificationDeadLetterQueue", () => {
  it("does not connect to Redis until the queue is first used", () => {
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates the in-app channel's own queue once and reuses it", () => {
    const first = getNotificationDeadLetterQueue("in_app");
    const second = getNotificationDeadLetterQueue("in_app");

    expect(first).toBe(second);
    expect(Queue).toHaveBeenCalledTimes(1);
    expect(Queue).toHaveBeenCalledWith("notification-in-app-dead-letter", {
      connection: { url: "redis://test" },
    });
    expect(NOTIFICATION_DEAD_LETTER_QUEUE_NAMES.in_app).toBe(
      "notification-in-app-dead-letter",
    );
  });

  it("gives the push channel its OWN queue, apart from the in-app one", () => {
    const push = getNotificationDeadLetterQueue("push");
    const inApp = getNotificationDeadLetterQueue("in_app");

    expect(push).not.toBe(inApp);
    expect(Queue).toHaveBeenCalledWith("notification-push-dead-letter", {
      connection: { url: "redis://test" },
    });
    expect(NOTIFICATION_DEAD_LETTER_QUEUE_NAMES.push).toBe(
      "notification-push-dead-letter",
    );
  });

  it("is a queue with no retries and no automatic clean-up: nothing processes it", () => {
    getNotificationDeadLetterQueue("in_app");

    const options = jest.mocked(Queue).mock.calls[0][1];
    expect(options).not.toHaveProperty("defaultJobOptions");
  });
});

describe("hasNoAttemptsLeft", () => {
  it("is true once all attempts are used", () => {
    expect(hasNoAttemptsLeft(asJob(failedJob()))).toBe(true);
  });

  it("is false while BullMQ will still retry", () => {
    expect(hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 1 })))).toBe(
      false,
    );
  });

  it("is true at once when the error says a retry cannot help (retryable: false), whatever the attempts", () => {
    const job = asJob(failedJob({ attemptsMade: 1, opts: { attempts: 5 } }));

    expect(hasNoAttemptsLeft(job, { retryable: false })).toBe(true);
  });

  it("stays false for a retryable error while attempts are left", () => {
    const job = asJob(failedJob({ attemptsMade: 1, opts: { attempts: 5 } }));

    expect(hasNoAttemptsLeft(job, { retryable: true })).toBe(false);
    expect(hasNoAttemptsLeft(job, new Error("boom"))).toBe(false);
    expect(hasNoAttemptsLeft(job, undefined)).toBe(false);
  });

  it("is still true after the last attempt, retryable or not", () => {
    expect(hasNoAttemptsLeft(asJob(failedJob()), { retryable: true })).toBe(
      true,
    );
  });

  it("treats a job without an attempts setting as one attempt", () => {
    expect(
      hasNoAttemptsLeft(asJob(failedJob({ attemptsMade: 1, opts: {} }))),
    ).toBe(true);
  });
});

describe("moveToNotificationDeadLetter", () => {
  it("stores ONLY ids, the channel, a code and numbers, in the channel's own queue", async () => {
    const job = failedJob();

    await expect(
      moveToNotificationDeadLetter(
        "in_app",
        asJob(job),
        Object.assign(new Error("boom"), { code: "ECONNREFUSED" }),
      ),
    ).resolves.toBe(true);

    expect(mockAdd).toHaveBeenCalledTimes(1);
    const [name, envelope, options] = mockAdd.mock.calls[0];
    expect(name).toBe("in_app");
    expect(envelope).toEqual({
      notificationId: ID,
      channel: "in_app",
      errorCode: "REDIS_UNAVAILABLE",
      attempts: 3,
      originalJobId: `in-app-${ID}`,
      failedAt: FAILED_AT,
    });
    expect(() => deadLetterEnvelopeSchema.parse(envelope)).not.toThrow();
    expect(options).toEqual({ jobId: `dead-${ID}` });
  });

  it("never stores the raw error message", async () => {
    await moveToNotificationDeadLetter(
      "in_app",
      asJob(failedJob()),
      new Error("connect ECONNREFUSED to olga@acme.test:6379"),
    );

    expect(JSON.stringify(mockAdd.mock.calls)).not.toContain("olga@acme.test");
  });

  it("removes the failed job from its own queue, only AFTER the dead letter is saved", async () => {
    const job = failedJob();

    await moveToNotificationDeadLetter("in_app", asJob(job), new Error("x"));

    expect(job.remove).toHaveBeenCalledTimes(1);
    expect(mockAdd.mock.invocationCallOrder[0]).toBeLessThan(
      job.remove.mock.invocationCallOrder[0],
    );
  });

  it("keeps the failed job where it is when the dead letter could not be saved", async () => {
    const job = failedJob();
    mockAdd.mockRejectedValue(new Error("Connection is closed."));

    await expect(
      moveToNotificationDeadLetter("in_app", asJob(job), new Error("x")),
    ).rejects.toThrow("Connection is closed.");
    expect(job.remove).not.toHaveBeenCalled();
  });

  it("replaces an older dead letter of the same notification", async () => {
    const older = { remove: jest.fn().mockResolvedValue(undefined) };
    mockGetJob.mockResolvedValue(older);

    await moveToNotificationDeadLetter(
      "in_app",
      asJob(failedJob()),
      new Error("x"),
    );

    expect(mockGetJob).toHaveBeenCalledWith(`dead-${ID}`);
    expect(older.remove).toHaveBeenCalledTimes(1);
    expect(older.remove.mock.invocationCallOrder[0]).toBeLessThan(
      mockAdd.mock.invocationCallOrder[0],
    );
  });

  it("gives the dead letter a fixed id with no ':'", () => {
    expect(deadLetterJobId(ID)).toBe(`dead-${ID}`);
    expect(deadLetterJobId(ID)).not.toContain(":");
  });

  it("does not park, and reports, a job whose data holds no valid notification id", async () => {
    const job = failedJob({ data: { notificationId: "not-a-uuid" } });

    await expect(
      moveToNotificationDeadLetter("in_app", asJob(job), new Error("x")),
    ).resolves.toBe(false);

    expect(mockAdd).not.toHaveBeenCalled();
    expect(job.remove).not.toHaveBeenCalled();
    expect(reportFailure).toHaveBeenCalledTimes(1);
    // Only the job id is reported, never the data it held.
    expect(JSON.stringify(jest.mocked(reportFailure).mock.calls)).not.toContain(
      "not-a-uuid",
    );
  });

  it("does not park a job with extra fields: content must never travel in a job", async () => {
    const job = failedJob({ data: { notificationId: ID, title: "Secret" } });

    await expect(
      moveToNotificationDeadLetter("in_app", asJob(job), new Error("x")),
    ).resolves.toBe(false);
    expect(mockAdd).not.toHaveBeenCalled();
  });
});

describe("cleanNotificationDeadLetters", () => {
  it("removes the channel's waiting dead letters older than the retention and answers their ids", async () => {
    mockClean.mockResolvedValue(["dead-a", "dead-b"]);

    await expect(cleanNotificationDeadLetters("in_app")).resolves.toEqual([
      "dead-a",
      "dead-b",
    ]);
    expect(mockClean).toHaveBeenCalledWith(
      NOTIFICATION_DEAD_LETTER_RETENTION_MS,
      1000,
      "wait",
    );
    expect(NOTIFICATION_DEAD_LETTER_RETENTION_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
