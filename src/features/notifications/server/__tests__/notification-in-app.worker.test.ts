import { Worker, type Job } from "bullmq";
import { reportFailure } from "../../../../core/http/report-failure";
import {
  IN_APP_QUEUE_NAME,
  NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS,
} from "../../constants";
import { notificationChangeSignal } from "../notification-change-signal";
import {
  cleanNotificationDeadLetters,
  hasNoAttemptsLeft,
  moveToNotificationDeadLetter,
} from "../notification-dead-letter.queue";
import {
  processInAppJob,
  startInAppDeadLetterCleanup,
  startInAppWorker,
} from "../notification-in-app.worker";
import { notificationRepository } from "../notification.repository";

// No Redis, no BullMQ internals, no database: the worker's own logic is what is under test.
jest.mock("bullmq", () => ({
  Worker: jest.fn().mockImplementation(() => ({ on: jest.fn() })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));
jest.mock("../notification.repository", () => ({
  notificationRepository: { findOwner: jest.fn() },
}));
jest.mock("../notification-change-signal", () => ({
  notificationChangeSignal: { bump: jest.fn() },
}));
// The dead letter queue has its own tests: here only WHEN the worker uses it is checked.
jest.mock("../notification-dead-letter.queue", () => ({
  cleanNotificationDeadLetters: jest.fn(),
  hasNoAttemptsLeft: jest.fn(),
  moveToNotificationDeadLetter: jest.fn(),
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const findOwner = jest.mocked(notificationRepository.findOwner);
const bump = jest.mocked(notificationChangeSignal.bump);

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const USER = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

const fakeJob = (data: unknown = { notificationId: ID }, id = `in-app-${ID}`) =>
  ({ name: "deliver", id, data, attemptsMade: 3 }) as unknown as Job;

beforeEach(() => {
  jest.clearAllMocks();
  findOwner.mockResolvedValue(USER);
  bump.mockResolvedValue(undefined);
});

describe("processInAppJob", () => {
  it("rings the doorbell of the person the notification is for", async () => {
    await processInAppJob(fakeJob());

    expect(findOwner).toHaveBeenCalledWith(ID);
    expect(bump).toHaveBeenCalledWith(USER);
  });

  it("finishes without ringing when the notification no longer exists", async () => {
    findOwner.mockResolvedValue(undefined);

    await expect(processInAppJob(fakeJob())).resolves.toBeUndefined();
    expect(bump).not.toHaveBeenCalled();
  });

  it("re-validates the job data: a bad job does nothing", async () => {
    await expect(
      processInAppJob(fakeJob({ notificationId: "nope" })),
    ).rejects.toThrow();
    expect(findOwner).not.toHaveBeenCalled();
    expect(bump).not.toHaveBeenCalled();
  });

  it("refuses a job that carries content", async () => {
    await expect(
      processInAppJob(fakeJob({ notificationId: ID, title: "Secret" })),
    ).rejects.toThrow();
    expect(bump).not.toHaveBeenCalled();
  });

  it("lets a Redis failure through, so BullMQ retries the job", async () => {
    bump.mockRejectedValue(new Error("Connection is closed."));

    await expect(processInAppJob(fakeJob())).rejects.toThrow(
      "Connection is closed.",
    );
  });

  it("lets a database failure through, so BullMQ retries the job", async () => {
    findOwner.mockRejectedValue(new Error("database down"));

    await expect(processInAppJob(fakeJob())).rejects.toThrow("database down");
  });
});

describe("startInAppWorker", () => {
  function failedHandler() {
    const worker = startInAppWorker();
    const onFailed = jest
      .mocked(worker.on)
      .mock.calls.find(([event]) => event === "failed")?.[1];
    return onFailed as (job: unknown, error: Error) => void;
  }

  it("listens on the in-app queue with the shared connection", () => {
    startInAppWorker();

    expect(Worker).toHaveBeenCalledWith(IN_APP_QUEUE_NAME, processInAppJob, {
      connection: { url: "redis://test" },
      concurrency: 10,
    });
  });

  it("parks a job in the in-app dead letter queue when it has no attempts left, and reports it", () => {
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(true);
    jest.mocked(moveToNotificationDeadLetter).mockResolvedValue(true);
    const job = fakeJob();
    const error = new Error("Connection is closed.");

    failedHandler()(job, error);

    expect(moveToNotificationDeadLetter).toHaveBeenCalledWith(
      "in_app",
      job,
      error,
    );
    expect(reportFailure).toHaveBeenCalledTimes(1);
    // Where is reported with the job id and a code only, never the job data.
    const [where] = jest.mocked(reportFailure).mock.calls[0];
    expect(where).toContain(`in-app-${ID}`);
    expect(where).toContain("REDIS_UNAVAILABLE");
  });

  it("does not use the dead letter queue while BullMQ will still retry", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(false);

    failedHandler()(fakeJob(), new Error("Connection is closed."));

    expect(moveToNotificationDeadLetter).not.toHaveBeenCalled();
    expect(reportFailure).not.toHaveBeenCalled();
  });

  it("logs a retry with the job id and a short code, never the raw message or the job data", () => {
    const logged = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(false);

    failedHandler()(
      fakeJob(),
      new Error("connect ECONNREFUSED to olga@acme.test"),
    );

    const text = JSON.stringify(logged.mock.calls);
    expect(text).toContain(`in-app-${ID}`);
    expect(text).not.toContain("olga@acme.test");
    logged.mockRestore();
  });

  it("reports, and does not crash, when moving to the dead letter queue itself fails", async () => {
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(true);
    jest
      .mocked(moveToNotificationDeadLetter)
      .mockRejectedValue(new Error("Connection is closed."));

    failedHandler()(fakeJob(), new Error("x"));
    await new Promise((resolve) => setImmediate(resolve));

    // Once for the job that failed for good, once for the failed move.
    expect(reportFailure).toHaveBeenCalledTimes(2);
  });
});

describe("startInAppDeadLetterCleanup", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(cleanNotificationDeadLetters).mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it("cleans the in-app dead letters once now and then every hour", () => {
    const stop = startInAppDeadLetterCleanup();
    expect(cleanNotificationDeadLetters).toHaveBeenCalledTimes(1);
    expect(cleanNotificationDeadLetters).toHaveBeenCalledWith("in_app");

    jest.advanceTimersByTime(NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS);
    expect(cleanNotificationDeadLetters).toHaveBeenCalledTimes(2);

    stop();
    jest.advanceTimersByTime(NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS);
    expect(cleanNotificationDeadLetters).toHaveBeenCalledTimes(2);
  });

  it("reports a failed cleanup instead of throwing", async () => {
    jest
      .mocked(cleanNotificationDeadLetters)
      .mockRejectedValue(new Error("Connection is closed."));

    const stop = startInAppDeadLetterCleanup();
    await Promise.resolve();
    await Promise.resolve();

    expect(reportFailure).toHaveBeenCalledTimes(1);
    stop();
  });
});
