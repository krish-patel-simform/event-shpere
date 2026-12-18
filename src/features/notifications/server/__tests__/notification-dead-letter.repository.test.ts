import { reportFailure } from "../../../../core/http/report-failure";
import { notificationDeadLetterRepository as repository } from "../notification-dead-letter.repository";

// No Redis: the dead letter queues are replaced by two fakes, one per channel.
const queues = {
  "notification-in-app-dead-letter": {
    getJobs: jest.fn(),
    getWaitingCount: jest.fn(),
    getJob: jest.fn(),
  },
  "notification-push-dead-letter": {
    getJobs: jest.fn(),
    getWaitingCount: jest.fn(),
    getJob: jest.fn(),
  },
};
const inApp = queues["notification-in-app-dead-letter"];
const push = queues["notification-push-dead-letter"];

jest.mock("bullmq", () => ({
  Queue: jest
    .fn()
    .mockImplementation((name: keyof typeof queues) => queues[name]),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));
const mockEnqueueInApp = jest.fn();
const mockEnqueuePush = jest.fn();
jest.mock("../notification-in-app.queue", () => ({
  enqueueInAppRetry: (id: string) => mockEnqueueInApp(id),
}));
jest.mock("../notification-push.queue", () => ({
  enqueuePushRetry: (id: string) => mockEnqueuePush(id),
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const NOW = 1_765_000_000_000;

function entry(
  n: number,
  channel: "in_app" | "push",
  failedAt: number,
  extra: Record<string, unknown> = {},
) {
  const notificationId = `7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c${String(n).padStart(4, "0")}`;
  return {
    id: `dead-${notificationId}`,
    data: {
      notificationId,
      channel,
      errorCode: "TIMEOUT",
      attempts: 3,
      originalJobId: `x-${notificationId}`,
      failedAt,
      ...extra,
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  delete (globalThis as { notificationDeadLetterQueues?: unknown })
    .notificationDeadLetterQueues;
  for (const queue of [inApp, push]) {
    queue.getJobs.mockResolvedValue([]);
    queue.getWaitingCount.mockResolvedValue(0);
    queue.getJob.mockResolvedValue(undefined);
  }
});

describe("findPage", () => {
  it("merges both channels, newest first, and adds up the totals", async () => {
    inApp.getJobs.mockResolvedValue([entry(1, "in_app", NOW - 3_000)]);
    inApp.getWaitingCount.mockResolvedValue(4);
    push.getJobs.mockResolvedValue([
      entry(2, "push", NOW),
      entry(3, "push", NOW - 5_000),
    ]);
    push.getWaitingCount.mockResolvedValue(2);

    const { records, total } = await repository.findPage(1, 10);

    expect(records.map((r) => [r.channel, r.failedAt])).toEqual([
      ["push", NOW],
      ["in_app", NOW - 3_000],
      ["push", NOW - 5_000],
    ]);
    expect(total).toBe(6);
  });

  it("reads one queue only when a channel is asked for", async () => {
    push.getJobs.mockResolvedValue([entry(2, "push", NOW)]);

    const { records } = await repository.findPage(1, 10, "push");

    expect(inApp.getJobs).not.toHaveBeenCalled();
    expect(records).toHaveLength(1);
  });

  it("cuts the requested page out of the merged list", async () => {
    push.getJobs.mockResolvedValue([
      entry(1, "push", NOW),
      entry(2, "push", NOW - 1_000),
      entry(3, "push", NOW - 2_000),
    ]);

    const { records } = await repository.findPage(2, 2, "push");

    // Page 2 of size 2 asks each queue for its first 4 entries and keeps the 3rd and 4th.
    expect(push.getJobs).toHaveBeenCalledWith(["waiting"], 0, 3, false);
    expect(records.map((r) => r.failedAt)).toEqual([NOW - 2_000]);
  });

  it("labels a record with the queue it came from", async () => {
    inApp.getJobs.mockResolvedValue([entry(1, "in_app", NOW)]);

    const { records } = await repository.findPage(1, 10);

    expect(records[0].channel).toBe("in_app");
  });

  it("skips an entry it cannot read and reports only its id", async () => {
    push.getJobs.mockResolvedValue([
      { id: "dead-bad", data: { title: "secret title", notificationId: "no" } },
      entry(2, "push", NOW),
    ]);

    const { records } = await repository.findPage(1, 10, "push");

    expect(records).toHaveLength(1);
    const [message] = (reportFailure as jest.Mock).mock.calls[0] as [string];
    expect(message).toContain("dead-bad");
    expect(message).not.toContain("secret title");
  });
});

describe("findOne", () => {
  it("looks the entry up by its dead letter id in the right channel's queue", async () => {
    push.getJob.mockResolvedValue(entry(2, "push", NOW));

    const found = await repository.findOne("push", ID);

    expect(push.getJob).toHaveBeenCalledWith(`dead-${ID}`);
    expect(inApp.getJob).not.toHaveBeenCalled();
    expect(found?.channel).toBe("push");
  });

  it("is undefined when the other channel holds it: ids are per queue", async () => {
    push.getJob.mockResolvedValue(entry(2, "push", NOW));

    expect(await repository.findOne("in_app", ID)).toBeUndefined();
  });
});

describe("remove", () => {
  it("removes the entry from that channel's queue", async () => {
    const remove = jest.fn();
    inApp.getJob.mockResolvedValue({ remove });

    await repository.remove("in_app", ID);

    expect(inApp.getJob).toHaveBeenCalledWith(`dead-${ID}`);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("does nothing when it is already gone", async () => {
    await expect(repository.remove("push", ID)).resolves.toBeUndefined();
  });
});

describe("enqueueRetry", () => {
  it("queues the delivery in the queue of its own channel", async () => {
    await repository.enqueueRetry("push", ID);
    await repository.enqueueRetry("in_app", ID);

    expect(mockEnqueuePush).toHaveBeenCalledWith(ID);
    expect(mockEnqueueInApp).toHaveBeenCalledWith(ID);
    expect(mockEnqueuePush).toHaveBeenCalledTimes(1);
    expect(mockEnqueueInApp).toHaveBeenCalledTimes(1);
  });
});
