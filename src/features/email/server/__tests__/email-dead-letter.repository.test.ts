import {
  accountSetupData,
  deadLetterEnvelope,
  deadLetterRecord,
} from "../../__fixtures__/email-dead-letter";
import { reportFailure } from "../../../../core/http/report-failure";
import { emailDeadLetterRepository } from "../email-dead-letter.repository";
import { enqueueEmailRetry } from "../email.queue";

// No Redis: the two queues are faked, so these tests check what the repository asks of them.
const mockQueue = {
  getJobs: jest.fn(),
  getWaitingCount: jest.fn(),
  getJob: jest.fn(),
};
const mockCleanEmailDeadLetters = jest.fn();
jest.mock("../email-dead-letter.queue", () => ({
  getEmailDeadLetterQueue: () => mockQueue,
  cleanEmailDeadLetters: () => mockCleanEmailDeadLetters(),
}));
jest.mock("../email.queue", () => ({ enqueueEmailRetry: jest.fn() }));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const queuedJob = (id: string, data: unknown = deadLetterEnvelope()) => ({
  id,
  data,
});

beforeEach(() => jest.resetAllMocks());

describe("emailDeadLetterRepository.removeExpired", () => {
  it("cleans the old dead letters and answers how many were removed", async () => {
    mockCleanEmailDeadLetters.mockResolvedValue(["dead-1", "dead-2"]);

    await expect(emailDeadLetterRepository.removeExpired()).resolves.toBe(2);
  });
});

describe("emailDeadLetterRepository.findPage", () => {
  it("reads the waiting jobs newest first, for the requested page", async () => {
    mockQueue.getJobs.mockResolvedValue([]);
    mockQueue.getWaitingCount.mockResolvedValue(0);

    await emailDeadLetterRepository.findPage(3, 10);

    // Page 3 of 10 = positions 20..29; `false` = newest first.
    expect(mockQueue.getJobs).toHaveBeenCalledWith(["waiting"], 20, 29, false);
  });

  it("returns the records and the total number of dead letters", async () => {
    mockQueue.getJobs.mockResolvedValue([
      queuedJob("dead-42"),
      queuedJob("dead-43"),
    ]);
    mockQueue.getWaitingCount.mockResolvedValue(25);

    const { records, total } = await emailDeadLetterRepository.findPage(1, 10);

    expect(total).toBe(25);
    expect(records.map((record) => record.id)).toEqual(["dead-42", "dead-43"]);
    expect(records[0].envelope.original.data).toEqual(accountSetupData);
  });

  it("skips an entry whose envelope is unreadable, and reports it without its data", async () => {
    mockQueue.getJobs.mockResolvedValue([
      queuedJob("dead-1", { not: "an envelope", link: "https://secret" }),
      queuedJob("dead-42"),
    ]);
    mockQueue.getWaitingCount.mockResolvedValue(2);

    const { records } = await emailDeadLetterRepository.findPage(1, 10);

    expect(records.map((record) => record.id)).toEqual(["dead-42"]);
    expect(reportFailure).toHaveBeenCalledTimes(1);
    expect(jest.mocked(reportFailure).mock.calls[0][0]).toContain("dead-1");
    expect(jest.mocked(reportFailure).mock.calls[0][0]).not.toContain("secret");
  });
});

describe("emailDeadLetterRepository.findById", () => {
  it("returns the record of an entry", async () => {
    mockQueue.getJob.mockResolvedValue(queuedJob("dead-42"));

    expect(await emailDeadLetterRepository.findById("dead-42")).toEqual(
      deadLetterRecord("dead-42"),
    );
    expect(mockQueue.getJob).toHaveBeenCalledWith("dead-42");
  });

  it("returns undefined for an id that is not in the queue", async () => {
    mockQueue.getJob.mockResolvedValue(undefined);

    expect(await emailDeadLetterRepository.findById("dead-9")).toBeUndefined();
  });
});

describe("emailDeadLetterRepository.remove", () => {
  it("removes the entry from the dead letter queue", async () => {
    const job = { remove: jest.fn().mockResolvedValue(undefined) };
    mockQueue.getJob.mockResolvedValue(job);

    await emailDeadLetterRepository.remove("dead-42");

    expect(job.remove).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the entry is already gone", async () => {
    mockQueue.getJob.mockResolvedValue(undefined);

    await expect(
      emailDeadLetterRepository.remove("dead-42"),
    ).resolves.toBeUndefined();
  });
});

describe("emailDeadLetterRepository.enqueueRetry", () => {
  it("queues the original email again, under the id it first had", async () => {
    await emailDeadLetterRepository.enqueueRetry(deadLetterRecord("dead-42"));

    expect(enqueueEmailRetry).toHaveBeenCalledWith(
      "account-setup",
      accountSetupData,
      "42",
    );
  });
});
