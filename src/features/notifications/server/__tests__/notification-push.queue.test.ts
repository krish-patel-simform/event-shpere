import { Queue } from "bullmq";
import {
  IN_APP_QUEUE_NAME,
  PUSH_BACKOFF_MS,
  PUSH_JOB_ATTEMPTS,
  PUSH_QUEUE_NAME,
} from "../../constants";
import { getInAppQueue } from "../notification-in-app.queue";
import {
  enqueuePushMany,
  enqueuePushRetry,
  getPushQueue,
  pushJobId,
} from "../notification-push.queue";

// No Redis: Queue is replaced, so these tests only check how the queue is set up and used.
const mockAddBulk = jest.fn().mockResolvedValue(undefined);
const mockAdd = jest.fn().mockResolvedValue(undefined);
const mockGetJob = jest.fn();
jest.mock("bullmq", () => ({
  Queue: jest.fn().mockImplementation(() => ({
    addBulk: mockAddBulk,
    add: mockAdd,
    getJob: mockGetJob,
  })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const OTHER = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

beforeEach(() => {
  jest.clearAllMocks();
  mockGetJob.mockResolvedValue(undefined);
  // The queues are cached on globalThis between calls; start each test without any.
  delete (globalThis as { notificationPushQueue?: unknown })
    .notificationPushQueue;
  delete (globalThis as { notificationInAppQueue?: unknown })
    .notificationInAppQueue;
});

describe("getPushQueue", () => {
  it("does not connect to Redis until the queue is first used", () => {
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates one queue and reuses it", () => {
    expect(getPushQueue()).toBe(getPushQueue());
    expect(Queue).toHaveBeenCalledTimes(1);
  });

  it("is its own queue, apart from the in-app one, so one channel never blocks the other", () => {
    getPushQueue();
    getInAppQueue();

    const names = (Queue as unknown as jest.Mock).mock.calls.map(
      ([name]) => name,
    );
    expect(names).toEqual([PUSH_QUEUE_NAME, IN_APP_QUEUE_NAME]);
    expect(PUSH_QUEUE_NAME).toBe("notification-push");
    expect(PUSH_QUEUE_NAME).not.toContain(":");
  });

  it("retries 5 times with exponential backoff, on the shared connection", () => {
    getPushQueue();

    expect(Queue).toHaveBeenCalledWith(
      PUSH_QUEUE_NAME,
      expect.objectContaining({
        connection: { url: "redis://test" },
        defaultJobOptions: expect.objectContaining({
          attempts: PUSH_JOB_ATTEMPTS,
          backoff: { type: "exponential", delay: PUSH_BACKOFF_MS },
        }),
      }),
    );
    expect(PUSH_JOB_ATTEMPTS).toBe(5);
  });

  it("forgets a delivered job at once, and keeps a failed one only as a safety net", () => {
    getPushQueue();

    const [, options] = (Queue as unknown as jest.Mock).mock.calls[0] as [
      string,
      { defaultJobOptions: Record<string, unknown> },
    ];
    expect(options.defaultJobOptions.removeOnComplete).toBe(true);
    expect(options.defaultJobOptions.removeOnFail).toEqual({
      age: 24 * 60 * 60,
    });
  });
});

describe("enqueuePushMany", () => {
  it("adds one job per notification, each holding ONLY the notification id", async () => {
    await enqueuePushMany([ID, OTHER]);

    expect(mockAddBulk).toHaveBeenCalledTimes(1);
    expect(mockAddBulk).toHaveBeenCalledWith([
      {
        name: "push",
        data: { notificationId: ID },
        opts: { jobId: `push-${ID}` },
      },
      {
        name: "push",
        data: { notificationId: OTHER },
        opts: { jobId: `push-${OTHER}` },
      },
    ]);
  });

  it("adds nothing for an empty list", async () => {
    await enqueuePushMany([]);

    expect(mockAddBulk).not.toHaveBeenCalled();
  });

  it("sends a big audience in pieces of 500, in order", async () => {
    const ids = Array.from(
      { length: 1_201 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );

    await enqueuePushMany(ids);

    expect(mockAddBulk.mock.calls.map(([jobs]) => jobs.length)).toEqual([
      500, 500, 201,
    ]);
  });

  it("gives the job a fixed id with no ':', so a double add is ignored by BullMQ", () => {
    expect(pushJobId(ID)).toBe(`push-${ID}`);
    expect(pushJobId(ID)).not.toContain(":");
  });

  it("lets a Redis failure through, so the caller decides what to do", async () => {
    mockAddBulk.mockRejectedValueOnce(new Error("Connection is closed."));

    await expect(enqueuePushMany([ID])).rejects.toThrow(
      "Connection is closed.",
    );
  });
});

describe("enqueuePushRetry (an admin's manual retry)", () => {
  it("adds ONE job with the same fixed id as the first time and a single attempt", async () => {
    await enqueuePushRetry(ID);

    expect(mockAdd).toHaveBeenCalledWith(
      "push",
      { notificationId: ID },
      { jobId: `push-${ID}`, attempts: 1 },
    );
  });

  it("clears a FAILED leftover with that id first, or BullMQ would ignore the new job", async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    mockGetJob.mockResolvedValue({
      isFailed: jest.fn().mockResolvedValue(true),
      remove,
    });

    await enqueuePushRetry(ID);

    expect(mockGetJob).toHaveBeenCalledWith(`push-${ID}`);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });

  it("leaves a job that is waiting or running alone: that is a double click", async () => {
    const remove = jest.fn();
    mockGetJob.mockResolvedValue({
      isFailed: jest.fn().mockResolvedValue(false),
      remove,
    });

    await enqueuePushRetry(ID);

    expect(remove).not.toHaveBeenCalled();
    // BullMQ itself ignores an add with the id of a job that exists.
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });

  it("lets a Redis failure through, so the entry stays in the dead letter queue", async () => {
    mockAdd.mockRejectedValueOnce(new Error("Connection is closed."));

    await expect(enqueuePushRetry(ID)).rejects.toThrow("Connection is closed.");
  });
});
