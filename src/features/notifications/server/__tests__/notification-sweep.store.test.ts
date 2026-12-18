import { getRedis } from "../../../../core/redis/redis";
import { NOTIFICATION_SWEEP_FLAG_TTL_SECONDS } from "../../constants";
import { notificationSweepStore } from "../notification-sweep.store";

jest.mock("../../../../core/redis/redis", () => ({ getRedis: jest.fn() }));

const A = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const B = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

const set = jest.fn();
const exec = jest.fn();
const del = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getRedis).mockReturnValue({
    pipeline: () => ({ set, exec }),
    del,
  } as never);
});

describe("notificationSweepStore.claim", () => {
  it("sets one flag per id with SET NX EX, in ONE round trip", async () => {
    exec.mockResolvedValue([
      [null, "OK"],
      [null, "OK"],
    ]);

    await notificationSweepStore.claim("push", [A, B]);

    expect(set).toHaveBeenNthCalledWith(
      1,
      `notification-sweep:push:${A}`,
      "1",
      "EX",
      NOTIFICATION_SWEEP_FLAG_TTL_SECONDS,
      "NX",
    );
    expect(set).toHaveBeenNthCalledWith(
      2,
      `notification-sweep:push:${B}`,
      "1",
      "EX",
      NOTIFICATION_SWEEP_FLAG_TTL_SECONDS,
      "NX",
    );
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("answers only the ids that were NOT flagged before, in order", async () => {
    exec.mockResolvedValue([
      [null, null], // A: already swept (SET NX answered null)
      [null, "OK"], // B: new
    ]);

    await expect(notificationSweepStore.claim("push", [A, B])).resolves.toEqual(
      [B],
    );
  });

  it("keeps a separate flag per channel", async () => {
    exec.mockResolvedValue([[null, "OK"]]);

    await notificationSweepStore.claim("email", [A]);

    expect(set.mock.calls[0][0]).toBe(`notification-sweep:email:${A}`);
  });

  it("does nothing for an empty list", async () => {
    await expect(notificationSweepStore.claim("push", [])).resolves.toEqual([]);

    expect(exec).not.toHaveBeenCalled();
  });

  it("lets a Redis failure through, so nothing is queued unchecked", async () => {
    exec.mockResolvedValue([[new Error("Connection is closed."), null]]);

    await expect(notificationSweepStore.claim("push", [A])).rejects.toThrow(
      "Connection is closed.",
    );
  });
});

describe("notificationSweepStore.release", () => {
  it("deletes the flags, so the next run tries these ids again", async () => {
    await notificationSweepStore.release("push", [A, B]);

    expect(del).toHaveBeenCalledWith(
      `notification-sweep:push:${A}`,
      `notification-sweep:push:${B}`,
    );
  });

  it("does nothing for an empty list", async () => {
    await notificationSweepStore.release("push", []);

    expect(del).not.toHaveBeenCalled();
  });
});
