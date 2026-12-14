import {
  createEmailFilterRebuildService,
  type EmailFilterRebuildDeps,
} from "../email-filter-rebuild.service";

jest.mock("../auth.repository", () => ({}));
jest.mock("../email-filter", () => ({}));

const startedAt = new Date("2026-12-14T10:00:00.000Z");

function setup(pages: string[][], recent: string[] = [], batchSize = 2) {
  const deps = {
    authRepository: {
      // Pages are served in order, whatever cursor is asked for; the cursors are checked below.
      listEmailsAfter: jest
        .fn()
        .mockImplementation(async () => pages.shift() ?? []),
      listEmailsCreatedSince: jest.fn().mockResolvedValue(recent),
    },
    emailFilter: {
      // Drains the batches like the real filter does, and answers with the count.
      rebuild: jest.fn(async (batches: AsyncIterable<string[]>) => {
        let total = 0;
        for await (const batch of batches) total += batch.length;
        return total;
      }),
      add: jest.fn().mockResolvedValue(undefined),
    },
    batchSize,
    now: () => startedAt,
  } satisfies EmailFilterRebuildDeps;
  return { deps, service: createEmailFilterRebuildService(deps) };
}

describe("emailFilterRebuildService.rebuild", () => {
  it("reads the emails page by page, each page starting after the last email of the one before", async () => {
    const { deps, service } = setup([
      ["a@x.test", "b@x.test"],
      ["c@x.test", "d@x.test"],
      ["e@x.test"], // shorter than a full page: the last one
    ]);

    const result = await service.rebuild();

    expect(result.emails).toBe(5);
    expect(jest.mocked(deps.authRepository.listEmailsAfter).mock.calls).toEqual(
      [
        [null, 2],
        ["b@x.test", 2],
        ["d@x.test", 2],
      ],
    );
  });

  it("stops on an empty page when the last full page was exactly full", async () => {
    const { deps, service } = setup([["a@x.test", "b@x.test"], []]);

    await expect(service.rebuild()).resolves.toMatchObject({ emails: 2 });
    expect(deps.authRepository.listEmailsAfter).toHaveBeenCalledTimes(2);
  });

  it("rebuilds an empty users table into an empty filter", async () => {
    const { service } = setup([]);

    await expect(service.rebuild()).resolves.toEqual({
      emails: 0,
      caughtUp: 0,
    });
  });

  it("then adds the accounts created while it ran, looking back a few minutes", async () => {
    const { deps, service } = setup(
      [["a@x.test"]],
      ["new1@x.test", "new2@x.test"],
    );

    const result = await service.rebuild();

    expect(result.caughtUp).toBe(2);
    expect(deps.authRepository.listEmailsCreatedSince).toHaveBeenCalledWith(
      new Date("2026-12-14T09:55:00.000Z"),
    );
    expect(deps.emailFilter.add).toHaveBeenCalledWith("new1@x.test");
    expect(deps.emailFilter.add).toHaveBeenCalledWith("new2@x.test");
  });

  it("does not catch up when the rebuild itself fails (the old filter stays)", async () => {
    const { deps, service } = setup([["a@x.test"]]);
    jest
      .mocked(deps.emailFilter.rebuild)
      .mockRejectedValue(new Error("Redis is down"));

    await expect(service.rebuild()).rejects.toThrow("Redis is down");
    expect(deps.authRepository.listEmailsCreatedSince).not.toHaveBeenCalled();
  });
});
