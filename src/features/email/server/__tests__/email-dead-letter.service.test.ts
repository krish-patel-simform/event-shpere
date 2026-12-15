import { NotFoundError } from "../../../../core/http/errors";
import {
  deadLetterDetail,
  deadLetterListItem,
  deadLetterRecord,
  FAILED_AT,
  SETUP_TOKEN,
} from "../../__fixtures__/email-dead-letter";
import type { EmailDeadLetterRepository } from "../email-dead-letter.repository";
import { createEmailDeadLetterService } from "../email-dead-letter.service";

// The real repository (and with it Redis) is never loaded: the service gets a fake one.
jest.mock("../email-dead-letter.repository", () => ({
  emailDeadLetterRepository: {},
}));

const repository = {
  findPage: jest.fn(),
  findById: jest.fn(),
  remove: jest.fn(),
  enqueueRetry: jest.fn(),
} satisfies Record<keyof EmailDeadLetterRepository, jest.Mock>;
const service = createEmailDeadLetterService(
  repository as unknown as EmailDeadLetterRepository,
);

beforeEach(() => {
  jest.resetAllMocks();
  repository.findById.mockResolvedValue(deadLetterRecord());
  repository.enqueueRetry.mockResolvedValue(undefined);
  repository.remove.mockResolvedValue(undefined);
});

describe("emailDeadLetterService.list", () => {
  it("asks for the requested page and answers rows with the paging meta", async () => {
    repository.findPage.mockResolvedValue({
      records: [deadLetterRecord()],
      total: 11,
    });

    const result = await service.list({ page: 2, pageSize: 5 });

    expect(repository.findPage).toHaveBeenCalledWith(2, 5);
    expect(result).toEqual({
      items: [deadLetterListItem],
      meta: { page: 2, pageSize: 5, total: 11 },
    });
  });

  it("answers an empty list when nothing failed", async () => {
    repository.findPage.mockResolvedValue({ records: [], total: 0 });

    const result = await service.list({ page: 1, pageSize: 10 });

    expect(result.items).toEqual([]);
    expect(result.meta.total).toBe(0);
  });

  it("never puts the one-time link in a row", async () => {
    repository.findPage.mockResolvedValue({
      records: [deadLetterRecord()],
      total: 1,
    });

    const result = await service.list({ page: 1, pageSize: 10 });

    expect(JSON.stringify(result)).not.toContain(SETUP_TOKEN);
  });
});

describe("emailDeadLetterService.get", () => {
  it("answers the detail of one dead letter", async () => {
    expect(await service.get("dead-42")).toEqual(deadLetterDetail);
    expect(repository.findById).toHaveBeenCalledWith("dead-42");
  });

  it("is a 404 when it is not in the queue (never failed, retried, discarded or cleaned)", async () => {
    repository.findById.mockResolvedValue(undefined);

    await expect(service.get("dead-9")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("emailDeadLetterService.retry", () => {
  it("queues the email again and removes it from the dead letter queue", async () => {
    const result = await service.retry("dead-42");

    expect(repository.enqueueRetry).toHaveBeenCalledWith(deadLetterRecord());
    expect(repository.remove).toHaveBeenCalledWith("dead-42");
    expect(result).toEqual({ id: "dead-42", status: "retrying" });
  });

  it("queues the retry BEFORE removing the entry, so a failure in between loses nothing", async () => {
    await service.retry("dead-42");

    expect(repository.enqueueRetry.mock.invocationCallOrder[0]).toBeLessThan(
      repository.remove.mock.invocationCallOrder[0],
    );
  });

  it("keeps the entry when the retry cannot be queued", async () => {
    repository.enqueueRetry.mockRejectedValue(new Error("Redis down"));

    await expect(service.retry("dead-42")).rejects.toThrow("Redis down");
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it("lets an admin retry an email again after an earlier retry failed", async () => {
    // 3 automatic attempts + 1 failed manual retry = 4: it is in the queue again.
    repository.findById.mockResolvedValue(
      deadLetterRecord("dead-42", {
        failure: { reason: "Still failing", attempts: 4, failedAt: FAILED_AT },
      }),
    );

    const result = await service.retry("dead-42");

    expect(result).toEqual({ id: "dead-42", status: "retrying" });
    expect(repository.enqueueRetry).toHaveBeenCalledTimes(1);
  });

  it("is a 404 and queues nothing when it is not in the dead letter queue", async () => {
    repository.findById.mockResolvedValue(undefined);

    await expect(service.retry("dead-9")).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.enqueueRetry).not.toHaveBeenCalled();
    expect(repository.remove).not.toHaveBeenCalled();
  });
});

describe("emailDeadLetterService.discard", () => {
  it("removes the entry without sending anything", async () => {
    await service.discard("dead-42");

    expect(repository.remove).toHaveBeenCalledWith("dead-42");
    expect(repository.enqueueRetry).not.toHaveBeenCalled();
  });

  it("is a 404 when it is not in the dead letter queue", async () => {
    repository.findById.mockResolvedValue(undefined);

    await expect(service.discard("dead-9")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(repository.remove).not.toHaveBeenCalled();
  });
});
