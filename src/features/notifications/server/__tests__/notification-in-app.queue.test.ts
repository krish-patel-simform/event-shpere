import { Queue } from "bullmq";
import {
  IN_APP_BACKOFF_MS,
  IN_APP_JOB_ATTEMPTS,
  IN_APP_QUEUE_NAME,
} from "../../constants";
import {
  enqueueInAppMany,
  getInAppQueue,
  inAppJobId,
} from "../notification-in-app.queue";

// No Redis: Queue is replaced, so these tests only check how the queue is set up and used.
const mockAddBulk = jest.fn().mockResolvedValue(undefined);
jest.mock("bullmq", () => ({
  Queue: jest.fn().mockImplementation(() => ({ addBulk: mockAddBulk })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const OTHER = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

beforeEach(() => {
  jest.clearAllMocks();
  // The queue is cached on globalThis between calls; start each test without one.
  delete (globalThis as { notificationInAppQueue?: unknown })
    .notificationInAppQueue;
});

describe("getInAppQueue", () => {
  it("does not connect to Redis until the queue is first used", () => {
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates one queue and reuses it", () => {
    expect(getInAppQueue()).toBe(getInAppQueue());
    expect(Queue).toHaveBeenCalledTimes(1);
  });

  it("retries 3 times with exponential backoff, on the shared connection", () => {
    getInAppQueue();

    expect(Queue).toHaveBeenCalledWith(
      IN_APP_QUEUE_NAME,
      expect.objectContaining({
        connection: { url: "redis://test" },
        defaultJobOptions: expect.objectContaining({
          attempts: IN_APP_JOB_ATTEMPTS,
          backoff: { type: "exponential", delay: IN_APP_BACKOFF_MS },
        }),
      }),
    );
    expect(IN_APP_JOB_ATTEMPTS).toBe(3);
  });

  it("forgets a delivered job at once, and keeps a failed one only as a safety net", () => {
    getInAppQueue();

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

describe("enqueueInAppMany", () => {
  it("adds one job per notification, each holding ONLY the notification id", async () => {
    await enqueueInAppMany([ID, OTHER]);

    expect(mockAddBulk).toHaveBeenCalledTimes(1);
    expect(mockAddBulk).toHaveBeenCalledWith([
      {
        name: "deliver",
        data: { notificationId: ID },
        opts: { jobId: `in-app-${ID}` },
      },
      {
        name: "deliver",
        data: { notificationId: OTHER },
        opts: { jobId: `in-app-${OTHER}` },
      },
    ]);
  });

  it("adds nothing for an empty list", async () => {
    await enqueueInAppMany([]);

    expect(mockAddBulk).not.toHaveBeenCalled();
  });

  it("sends a big audience in pieces of 500, in order, never one giant call", async () => {
    const ids = Array.from(
      { length: 1_201 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );

    await enqueueInAppMany(ids);

    expect(mockAddBulk.mock.calls.map(([jobs]) => jobs.length)).toEqual([
      500, 500, 201,
    ]);
    expect(mockAddBulk.mock.calls[0][0][0].data.notificationId).toBe(ids[0]);
    expect(mockAddBulk.mock.calls[2][0][200].data.notificationId).toBe(
      ids[1_200],
    );
  });

  it("gives the job a fixed id with no ':', so a double add is ignored by BullMQ", async () => {
    expect(inAppJobId(ID)).toBe(`in-app-${ID}`);
    expect(inAppJobId(ID)).not.toContain(":");
    expect(inAppJobId(ID)).toBe(inAppJobId(ID));
  });

  it("lets a Redis failure through, so the caller decides what to do", async () => {
    mockAddBulk.mockRejectedValueOnce(new Error("Connection is closed."));

    await expect(enqueueInAppMany([ID])).rejects.toThrow(
      "Connection is closed.",
    );
  });
});
